// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "./interfaces/IERC20.sol";
import {IRiskKernel} from "./interfaces/IRiskKernel.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";
import {IRwaSettlementVenue} from "./interfaces/IRwaSettlementVenue.sol";
import {SafeERC20Lib} from "./libraries/SafeERC20Lib.sol";

/// @title MandateRailVault
/// @author MandateRail USDG Protocol (Arbitrum Open House Sao Paulo — Singapore Team)
/// @notice Institutional non-custodial Paxos USDG + Robinhood Chain Tokenized-Equity (RWA) Treasury Vault.
///         Enforces deterministic on-chain AI Agent risk boundaries via Arbitrum Stylus Rust WASM (`IRiskKernel`):
///         - EIP-712 owner-signed TreasuryMandates with optional Stylus Ed25519 TEE/Enclave co-signing
///         - Per-trade and per-epoch USDG spend caps + unique intent-nonce replay protection
///         - 99% 1-Day Parametric Portfolio VaR (w^T Sigma w), High-Water-Mark Drawdown circuit breaker,
///           Oracle staleness & Mark-vs-TWAP flash-loan deviation guard, and per-asset concentration limit
///         - Sorted-pair Keccak-256 Merkle Policy Proof allowlisting (chainId, asset, venue, assetClassTag)
///         - Instant human Kill-Switch + Cross-Chain Policy Router global revocation hook
contract MandateRailVault {
    using SafeERC20Lib for address;

    // -------------------------------------------------------------------------
    // Canonical Arbitrum & Robinhood Chain Paxos USDG Constants
    // -------------------------------------------------------------------------
    uint256 public constant ARBITRUM_ONE_CHAIN_ID = 42161;
    address public constant ARBITRUM_ONE_USDG = 0x004B506865409877C9fA29bfb1ebA929984B9bbC;
    uint256 public constant ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
    address public constant ARBITRUM_SEPOLIA_USDG = 0xFFC95faa3d63Cde504a05B567C600B78C0b41892;
    uint256 public constant ROBINHOOD_MAINNET_CHAIN_ID = 4663;
    uint256 public constant ROBINHOOD_TESTNET_CHAIN_ID = 46630;
    address public constant ROBINHOOD_USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;

    uint256 public constant MAX_TRACKED_EQUITIES = 7; // +1 USDG reserve = 8 total assets
    uint256 public constant BPS_DENOM = 10_000;
    uint256 private constant SECP256K1N_HALF =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    bytes32 public constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    bytes32 public constant MANDATE_TYPEHASH =
        keccak256(
            "TreasuryMandate(bytes32 mandateId,address agent,uint256 maxSingleTradeUsdg,uint256 maxEpochSpendUsdg,uint64 epochDurationSeconds,uint64 validAfter,uint64 deadline,uint16 maxVarBps,uint16 maxDrawdownBps,uint16 maxSlippageBps,uint16 maxAssetWeightBps,bytes32 policyMerkleRoot,bool requireEnclaveCosign)"
        );

    bytes32 private constant NAME_HASH = keccak256("MandateRailVault");
    bytes32 private constant VERSION_HASH = keccak256("2");

    // -------------------------------------------------------------------------
    // Deterministic Custom Errors
    // -------------------------------------------------------------------------
    error UnauthorizedCaller(address caller);
    error InvalidZeroAddress();
    error InvalidAmount();
    error VaultPaused();
    error CircuitBreakerTripped(uint32 drawdownBps, uint16 maxDrawdownBps);
    error ReentrancyDetected();
    error MaxTrackedAssetsReached();
    error AssetAlreadyTracked(address asset);
    error AssetNotTracked(address asset);
    error InvalidCovarianceDimensions(uint256 expected, uint256 actual);
    error InvalidMandateWindow(uint64 validAfter, uint64 deadline);
    error InvalidEpochDuration();
    error MandateRevoked(bytes32 mandateId);
    error MandateNotYetValid(uint64 validAfter, uint64 nowTs);
    error MandateExpired(uint64 deadline, uint64 nowTs);
    error CallerNotMandateAgent(address caller, address expectedAgent);
    error InvalidMandateSignature(address recovered);
    error InvalidEnclaveSignature(address derivedSigner);
    error IntentNonceAlreadyUsed(bytes32 intentNonce);
    error SingleTradeCapExceeded(uint256 requested, uint256 cap);
    error EpochSpendCapExceeded(uint256 projected, uint256 cap);
    error PolicyMerkleProofRejected(address asset, address venue);
    error StaleOracleFeed(address asset, uint64 updatedAt, uint64 nowTs, uint64 maxAge);
    error InvalidOraclePrice(address asset);
    error RiskKernelRejected(
        uint8 reasonCode,
        uint32 portfolioVarBps,
        uint32 drawdownBps,
        uint32 slippageBps,
        uint32 maxWeightObservedBps
    );
    error InsufficientUsdgBalance(uint256 requested, uint256 available);
    error InsufficientAssetBalance(address asset, uint256 requested, uint256 available);
    error SettlementOutputBelowMin(uint256 actualOut, uint256 minOut);

    // -------------------------------------------------------------------------
    // Data Structures
    // -------------------------------------------------------------------------
    struct TreasuryMandate {
        bytes32 mandateId;
        address agent;
        uint256 maxSingleTradeUsdg;
        uint256 maxEpochSpendUsdg;
        uint64 epochDurationSeconds;
        uint64 validAfter;
        uint64 deadline;
        uint16 maxVarBps;
        uint16 maxDrawdownBps;
        uint16 maxSlippageBps;
        uint16 maxAssetWeightBps;
        bytes32 policyMerkleRoot;
        bool requireEnclaveCosign;
    }

    struct RebalanceIntent {
        bytes32 intentNonce;
        address targetAsset;
        address venue;
        bytes32 assetClassTag;
        bool isBuy; // true = buy RWA equity with USDG; false = sell RWA equity for USDG
        uint256 amountIn; // USDG (6 dec) when isBuy, or RWA equity (18 dec) when !isBuy
        uint256 minAmountOut;
        bytes32[] merkleProof;
        bytes enclaveSignature;
        bytes32 enclavePubkey;
    }

    struct UsdgSettlementIntent {
        bytes32 intentNonce;
        address recipient;
        address venueTag;
        bytes32 assetClassTag;
        uint256 amountUsdg;
        bytes32[] merkleProof;
        bytes enclaveSignature;
        bytes32 enclavePubkey;
    }

    struct DryRunResult {
        bool allowed;
        uint8 reasonCode;
        uint32 portfolioVarBps;
        uint32 drawdownBps;
        uint32 slippageBps;
        uint32 maxWeightObservedBps;
        uint256 projectedNavUsdg;
        uint256 quotedOut;
        uint256 effectivePriceE8;
    }

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------
    event UsdgDeposited(address indexed depositor, uint256 amountUsdg, uint256 newPeakNavUsdg);
    event UsdgWithdrawn(address indexed owner, address indexed recipient, uint256 amountUsdg);
    event TrackedAssetRegistered(address indexed asset, uint256 index);
    event CovarianceMatrixUpdated(uint256 dimension, uint256 entries);
    event RiskKernelUpdated(address indexed oldKernel, address indexed newKernel);
    event PolicyRouterUpdated(address indexed oldRouter, address indexed newRouter);
    event EnclaveSignerUpdated(address indexed signer, bool approved);
    event MandateRevocationChanged(bytes32 indexed mandateId, bool revoked, address indexed actor);
    event VaultPauseChanged(bool paused);
    event CircuitBreakerStatusChanged(bool tripped, uint32 drawdownBps, uint256 currentNavUsdg, uint256 peakNavUsdg);
    event RebalanceExecuted(
        bytes32 indexed mandateId,
        bytes32 indexed intentNonce,
        address indexed targetAsset,
        address venue,
        bool isBuy,
        uint256 notionalUsdg,
        uint256 assetAmount,
        uint256 effectivePriceE8,
        uint32 portfolioVarBps,
        uint32 drawdownBps,
        uint32 slippageBps
    );
    event UsdgSettlementExecuted(
        bytes32 indexed mandateId,
        bytes32 indexed intentNonce,
        address indexed recipient,
        uint256 amountUsdg,
        uint256 epochSpendAfter
    );

    // -------------------------------------------------------------------------
    // Storage
    // -------------------------------------------------------------------------
    address public immutable usdg;
    address public immutable oracle;
    uint256 private immutable _initialChainId;
    bytes32 private immutable _initialDomainSeparator;

    address public owner;
    address public guardian;
    address public riskKernel;
    address public policyRouter;

    bool public paused;
    bool public circuitBreakerTripped;
    uint256 private _reentrancyLock = 1;

    uint64 public maxOracleAgeSeconds = 900; // 15-minute institutional freshness SLA
    uint16 public globalMaxDrawdownBps = 500; // 5.00% HWM emergency latch
    uint256 public peakNavUsdg;
    uint256 public totalVolumeUsdg;
    uint256 public totalExecutions;

    address[] public trackedAssets;
    mapping(address => uint256) public trackedAssetIndexPlusOne; // 1..MAX_TRACKED_EQUITIES
    int64[] private _covMatrixBps2; // flattened (1 + trackedAssets.length)^2

    mapping(bytes32 => bool) public revokedMandates;
    mapping(bytes32 => bool) public usedIntentNonces;
    mapping(bytes32 => mapping(uint256 => uint256)) public mandateEpochSpend;
    mapping(address => bool) public approvedEnclaveSigners;

    // -------------------------------------------------------------------------
    // Modifiers
    // -------------------------------------------------------------------------
    modifier nonReentrant() {
        if (_reentrancyLock != 1) revert ReentrancyDetected();
        _reentrancyLock = 2;
        _;
        _reentrancyLock = 1;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert UnauthorizedCaller(msg.sender);
        _;
    }

    modifier onlyOwnerOrGuardian() {
        if (msg.sender != owner && msg.sender != guardian) revert UnauthorizedCaller(msg.sender);
        _;
    }

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------
    constructor(
        address owner_,
        address usdg_,
        address oracle_,
        address riskKernel_,
        uint16 globalMaxDrawdownBps_
    ) {
        if (usdg_ == address(0) || oracle_ == address(0) || riskKernel_ == address(0)) {
            revert InvalidZeroAddress();
        }
        owner = owner_ == address(0) ? msg.sender : owner_;
        guardian = owner;
        usdg = usdg_;
        oracle = oracle_;
        riskKernel = riskKernel_;
        if (globalMaxDrawdownBps_ > 0) {
            globalMaxDrawdownBps = globalMaxDrawdownBps_;
        }
        // Default 1x1 covariance matrix for 100% USDG reserve (0 variance)
        _covMatrixBps2.push(0);

        _initialChainId = block.chainid;
        _initialDomainSeparator = _buildDomainSeparator(block.chainid);
    }

    // -------------------------------------------------------------------------
    // EIP-712 Domain & Hashing
    // -------------------------------------------------------------------------
    function _buildDomainSeparator(uint256 chainId_) internal view returns (bytes32) {
        return keccak256(
            abi.encode(EIP712_DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, chainId_, address(this))
        );
    }

    function domainSeparator() public view returns (bytes32) {
        return block.chainid == _initialChainId
            ? _initialDomainSeparator
            : _buildDomainSeparator(block.chainid);
    }

    function hashMandate(TreasuryMandate calldata m) public pure returns (bytes32) {
        return keccak256(
            abi.encode(
                MANDATE_TYPEHASH,
                m.mandateId,
                m.agent,
                m.maxSingleTradeUsdg,
                m.maxEpochSpendUsdg,
                m.epochDurationSeconds,
                m.validAfter,
                m.deadline,
                m.maxVarBps,
                m.maxDrawdownBps,
                m.maxSlippageBps,
                m.maxAssetWeightBps,
                m.policyMerkleRoot,
                m.requireEnclaveCosign
            )
        );
    }

    function computeMandateDigest(TreasuryMandate calldata m) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), hashMandate(m)));
    }

    function computePolicyLeaf(
        uint256 chainId_,
        address asset,
        address venue,
        bytes32 assetClassTag
    ) public pure returns (bytes32) {
        return keccak256(abi.encode(chainId_, asset, venue, assetClassTag));
    }

    // -------------------------------------------------------------------------
    // Governance & Treasury Funding
    // -------------------------------------------------------------------------
    function depositUsdg(uint256 amountUsdg) external nonReentrant {
        if (amountUsdg == 0) revert InvalidAmount();
        usdg.safeTransferFrom(msg.sender, address(this), amountUsdg);
        uint256 nav = computePortfolioNavUsdg();
        if (nav > peakNavUsdg) {
            peakNavUsdg = nav;
        }
        emit UsdgDeposited(msg.sender, amountUsdg, peakNavUsdg);
    }

    function withdrawUsdg(address recipient, uint256 amountUsdg) external onlyOwner nonReentrant {
        if (recipient == address(0)) revert InvalidZeroAddress();
        if (amountUsdg == 0) revert InvalidAmount();
        uint256 bal = IERC20(usdg).balanceOf(address(this));
        if (bal < amountUsdg) revert InsufficientUsdgBalance(amountUsdg, bal);
        usdg.safeTransfer(recipient, amountUsdg);
        // Re-anchor HWM down on owner withdrawal so legitimate redemptions do not falsely trigger drawdown
        uint256 nav = computePortfolioNavUsdg();
        if (nav < peakNavUsdg) {
            peakNavUsdg = nav;
        }
        emit UsdgWithdrawn(msg.sender, recipient, amountUsdg);
    }

    function registerTrackedAsset(address asset) external onlyOwner {
        if (asset == address(0) || asset == usdg) revert InvalidZeroAddress();
        if (trackedAssetIndexPlusOne[asset] != 0) revert AssetAlreadyTracked(asset);
        if (trackedAssets.length >= MAX_TRACKED_EQUITIES) revert MaxTrackedAssetsReached();
        trackedAssets.push(asset);
        uint256 idx = trackedAssets.length; // 1-based slot (0 is USDG)
        trackedAssetIndexPlusOne[asset] = idx;
        emit TrackedAssetRegistered(asset, idx);
    }

    function setCovarianceMatrix(int64[] calldata covMatrixBps2) external onlyOwner {
        uint256 dim = trackedAssets.length + 1;
        uint256 expected = dim * dim;
        if (covMatrixBps2.length != expected) {
            revert InvalidCovarianceDimensions(expected, covMatrixBps2.length);
        }
        delete _covMatrixBps2;
        for (uint256 i = 0; i < expected; ++i) {
            _covMatrixBps2.push(covMatrixBps2[i]);
        }
        emit CovarianceMatrixUpdated(dim, expected);
    }

    function setRiskKernel(address newKernel) external onlyOwner {
        if (newKernel == address(0)) revert InvalidZeroAddress();
        address old = riskKernel;
        riskKernel = newKernel;
        emit RiskKernelUpdated(old, newKernel);
    }

    function setPolicyRouter(address newRouter) external onlyOwner {
        address old = policyRouter;
        policyRouter = newRouter;
        emit PolicyRouterUpdated(old, newRouter);
    }

    function setGuardian(address newGuardian) external onlyOwner {
        if (newGuardian == address(0)) revert InvalidZeroAddress();
        guardian = newGuardian;
    }

    function setMaxOracleAge(uint64 newMaxAgeSeconds) external onlyOwner {
        maxOracleAgeSeconds = newMaxAgeSeconds;
    }

    function setApprovedEnclaveSigner(address signer, bool approved) external onlyOwner {
        if (signer == address(0)) revert InvalidZeroAddress();
        approvedEnclaveSigners[signer] = approved;
        emit EnclaveSignerUpdated(signer, approved);
    }

    function setPaused(bool paused_) external onlyOwnerOrGuardian {
        paused = paused_;
        emit VaultPauseChanged(paused_);
    }

    function revokeMandate(bytes32 mandateId, bool revoked) external onlyOwnerOrGuardian {
        revokedMandates[mandateId] = revoked;
        emit MandateRevocationChanged(mandateId, revoked, msg.sender);
    }

    function revokeMandateFromRouter(bytes32 mandateId) external {
        if (msg.sender != policyRouter || policyRouter == address(0)) {
            revert UnauthorizedCaller(msg.sender);
        }
        revokedMandates[mandateId] = true;
        emit MandateRevocationChanged(mandateId, true, msg.sender);
    }

    /// @notice Permissionless watchdog latch: trips circuit breaker if live mark-to-market drawdown exceeds global limit.
    function checkAndTripDrawdownBreaker() external returns (bool tripped, uint32 drawdownBps) {
        uint256 nav = computePortfolioNavUsdg();
        if (peakNavUsdg > 0 && nav < peakNavUsdg) {
            drawdownBps = uint32(((peakNavUsdg - nav) * BPS_DENOM) / peakNavUsdg);
            if (drawdownBps > globalMaxDrawdownBps) {
                circuitBreakerTripped = true;
                emit CircuitBreakerStatusChanged(true, drawdownBps, nav, peakNavUsdg);
                return (true, drawdownBps);
            }
        }
        return (circuitBreakerTripped, drawdownBps);
    }

    function resetCircuitBreaker(bool reanchorPeakNav) external onlyOwner {
        circuitBreakerTripped = false;
        uint256 nav = computePortfolioNavUsdg();
        if (reanchorPeakNav) {
            peakNavUsdg = nav;
        }
        emit CircuitBreakerStatusChanged(false, 0, nav, peakNavUsdg);
    }

    // -------------------------------------------------------------------------
    // Portfolio Valuation & Weight Computation
    // -------------------------------------------------------------------------
    function getTrackedAssets() external view returns (address[] memory) {
        return trackedAssets;
    }

    function getCovarianceMatrix() external view returns (int64[] memory) {
        return _covMatrixBps2;
    }

    function _freshPrice(address asset) internal view returns (uint256 markPriceE8, uint256 twapPriceE8) {
        uint64 updatedAt;
        (markPriceE8, twapPriceE8, updatedAt) = IPriceOracle(oracle).getPrice(asset);
        if (markPriceE8 == 0 || twapPriceE8 == 0) revert InvalidOraclePrice(asset);
        if (updatedAt > block.timestamp || (block.timestamp - updatedAt) > maxOracleAgeSeconds) {
            revert StaleOracleFeed(asset, updatedAt, uint64(block.timestamp), maxOracleAgeSeconds);
        }
    }

    /// @notice Computes total portfolio NAV in 6-decimal Paxos USDG using live oracle marks.
    function computePortfolioNavUsdg() public view returns (uint256 totalNavUsdg) {
        totalNavUsdg = IERC20(usdg).balanceOf(address(this));
        uint256 len = trackedAssets.length;
        for (uint256 i = 0; i < len; ++i) {
            address asset = trackedAssets[i];
            uint256 bal = IERC20(asset).balanceOf(address(this));
            if (bal > 0) {
                (uint256 markPriceE8, ) = _freshPrice(asset);
                // bal (1e18) * markPriceE8 (1e8) / 1e20 => 1e6 USDG
                totalNavUsdg += (bal * markPriceE8) / 1e20;
            }
        }
    }

    function _computePostTradeWeights(
        address targetAsset,
        bool isBuy,
        uint256 usdgDelta,
        uint256 assetDelta
    ) internal view returns (uint16[] memory weightsBps, uint256 projectedNavUsdg) {
        uint256 len = trackedAssets.length;
        uint256 n = len + 1;
        uint256[] memory values = new uint256[](n);

        uint256 curUsdg = IERC20(usdg).balanceOf(address(this));
        values[0] = isBuy ? (curUsdg >= usdgDelta ? curUsdg - usdgDelta : 0) : (curUsdg + usdgDelta);
        projectedNavUsdg = values[0];

        for (uint256 i = 0; i < len; ++i) {
            address asset = trackedAssets[i];
            uint256 bal = IERC20(asset).balanceOf(address(this));
            if (asset == targetAsset) {
                bal = isBuy ? (bal + assetDelta) : (bal >= assetDelta ? bal - assetDelta : 0);
            }
            if (bal > 0) {
                (uint256 markPriceE8, ) = _freshPrice(asset);
                uint256 val = (bal * markPriceE8) / 1e20;
                values[i + 1] = val;
                projectedNavUsdg += val;
            }
        }

        weightsBps = new uint16[](n);
        if (projectedNavUsdg == 0) {
            weightsBps[0] = uint16(BPS_DENOM);
            return (weightsBps, 0);
        }

        uint256 assigned = 0;
        for (uint256 i = 1; i < n; ++i) {
            uint256 w = (values[i] * BPS_DENOM) / projectedNavUsdg;
            weightsBps[i] = uint16(w);
            assigned += w;
        }
        // USDG reserve absorbs exact rounding remainder so sum(weightsBps) == 10_000 deterministically.
        weightsBps[0] = uint16(BPS_DENOM - assigned);
    }

    // -------------------------------------------------------------------------
    // Signature & Mandate Validation
    // -------------------------------------------------------------------------
    function _recoverEcdsa(bytes32 digest, bytes calldata sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > SECP256K1N_HALF) return address(0);
        return ecrecover(digest, v, r, s);
    }

    function _validateMandateAndAuth(
        TreasuryMandate calldata mandate,
        bytes calldata ownerSignature,
        bytes32 intentNonce,
        uint256 notionalUsdg,
        bytes calldata enclaveSignature,
        bytes32 enclavePubkey,
        address caller
    ) internal view returns (uint256 epochId, uint256 projectedEpochSpend) {
        if (paused) revert VaultPaused();
        if (circuitBreakerTripped) {
            revert CircuitBreakerTripped(globalMaxDrawdownBps, globalMaxDrawdownBps);
        }
        if (mandate.epochDurationSeconds == 0) revert InvalidEpochDuration();
        if (mandate.deadline <= mandate.validAfter) {
            revert InvalidMandateWindow(mandate.validAfter, mandate.deadline);
        }
        if (revokedMandates[mandate.mandateId]) revert MandateRevoked(mandate.mandateId);
        if (block.timestamp < mandate.validAfter) {
            revert MandateNotYetValid(mandate.validAfter, uint64(block.timestamp));
        }
        if (block.timestamp > mandate.deadline) {
            revert MandateExpired(mandate.deadline, uint64(block.timestamp));
        }
        if (caller != mandate.agent) revert CallerNotMandateAgent(caller, mandate.agent);
        if (usedIntentNonces[intentNonce]) revert IntentNonceAlreadyUsed(intentNonce);
        if (notionalUsdg == 0) revert InvalidAmount();
        if (notionalUsdg > mandate.maxSingleTradeUsdg) {
            revert SingleTradeCapExceeded(notionalUsdg, mandate.maxSingleTradeUsdg);
        }

        bytes32 digest = computeMandateDigest(mandate);
        address recovered = _recoverEcdsa(digest, ownerSignature);
        if (recovered == address(0) || recovered != owner) {
            revert InvalidMandateSignature(recovered);
        }

        if (mandate.requireEnclaveCosign) {
            bytes32 intentDigest = keccak256(abi.encodePacked(digest, intentNonce));
            (bool ok, address derived) = IRiskKernel(riskKernel).verifyEnclaveEd25519(
                intentDigest,
                enclaveSignature,
                enclavePubkey
            );
            if (!ok || !approvedEnclaveSigners[derived]) {
                revert InvalidEnclaveSignature(derived);
            }
        }

        epochId = block.timestamp / mandate.epochDurationSeconds;
        projectedEpochSpend = mandateEpochSpend[mandate.mandateId][epochId] + notionalUsdg;
        if (projectedEpochSpend > mandate.maxEpochSpendUsdg) {
            revert EpochSpendCapExceeded(projectedEpochSpend, mandate.maxEpochSpendUsdg);
        }
    }

    // -------------------------------------------------------------------------
    // Core Atomic RWA Rebalance & Dry-Run Policy Simulation
    // -------------------------------------------------------------------------
    function dryRunRebalance(
        TreasuryMandate calldata mandate,
        bytes calldata ownerSignature,
        RebalanceIntent calldata intent
    ) external view returns (DryRunResult memory res) {
        if (trackedAssetIndexPlusOne[intent.targetAsset] == 0) {
            res.reasonCode = 11; // Untracked asset
            return res;
        }
        (uint256 markPriceE8, uint256 twapPriceE8) = _freshPrice(intent.targetAsset);
        uint256 notionalUsdg;
        uint256 assetAmount;
        if (intent.isBuy) {
            notionalUsdg = intent.amountIn;
            (assetAmount, res.effectivePriceE8) = IRwaSettlementVenue(intent.venue).quoteBuyAsset(
                intent.targetAsset,
                intent.amountIn
            );
            res.quotedOut = assetAmount;
        } else {
            assetAmount = intent.amountIn;
            (notionalUsdg, res.effectivePriceE8) = IRwaSettlementVenue(intent.venue).quoteSellAsset(
                intent.targetAsset,
                intent.amountIn
            );
            res.quotedOut = notionalUsdg;
        }

        _validateMandateAndAuth(
            mandate,
            ownerSignature,
            intent.intentNonce,
            notionalUsdg,
            intent.enclaveSignature,
            intent.enclavePubkey,
            mandate.agent
        );

        bytes32 leaf = computePolicyLeaf(block.chainid, intent.targetAsset, intent.venue, intent.assetClassTag);
        bool merkleOk = IRiskKernel(riskKernel).verifyPolicyMerkleProof(
            mandate.policyMerkleRoot,
            leaf,
            intent.merkleProof
        );
        if (!merkleOk) {
            res.reasonCode = 12; // Policy Merkle rejected
            return res;
        }

        uint16[] memory weightsBps;
        (weightsBps, res.projectedNavUsdg) = _computePostTradeWeights(
            intent.targetAsset,
            intent.isBuy,
            notionalUsdg,
            assetAmount
        );

        (
            res.allowed,
            res.reasonCode,
            res.portfolioVarBps,
            res.drawdownBps,
            res.slippageBps,
            res.maxWeightObservedBps
        ) = IRiskKernel(riskKernel).evaluatePortfolioRisk(
            weightsBps,
            _covMatrixBps2,
            res.projectedNavUsdg,
            peakNavUsdg,
            res.effectivePriceE8,
            markPriceE8,
            twapPriceE8,
            mandate.maxVarBps,
            mandate.maxDrawdownBps,
            mandate.maxSlippageBps,
            mandate.maxAssetWeightBps
        );
    }

    function executeRebalance(
        TreasuryMandate calldata mandate,
        bytes calldata ownerSignature,
        RebalanceIntent calldata intent
    ) external nonReentrant returns (uint256 amountOut, uint256 effectivePriceE8) {
        if (trackedAssetIndexPlusOne[intent.targetAsset] == 0) {
            revert AssetNotTracked(intent.targetAsset);
        }
        if (intent.venue == address(0)) revert InvalidZeroAddress();
        if (intent.amountIn == 0) revert InvalidAmount();

        // 1. Fresh oracle check (reverts deterministically on stale or zero price)
        (uint256 markPriceE8, uint256 twapPriceE8) = _freshPrice(intent.targetAsset);

        // 2. Quote trade notional & balance availability
        uint256 notionalUsdg;
        uint256 quotedAssetDelta;
        if (intent.isBuy) {
            notionalUsdg = intent.amountIn;
            uint256 usdgBal = IERC20(usdg).balanceOf(address(this));
            if (usdgBal < notionalUsdg) revert InsufficientUsdgBalance(notionalUsdg, usdgBal);
            (quotedAssetDelta, effectivePriceE8) = IRwaSettlementVenue(intent.venue).quoteBuyAsset(
                intent.targetAsset,
                intent.amountIn
            );
        } else {
            quotedAssetDelta = intent.amountIn;
            uint256 assetBal = IERC20(intent.targetAsset).balanceOf(address(this));
            if (assetBal < quotedAssetDelta) {
                revert InsufficientAssetBalance(intent.targetAsset, quotedAssetDelta, assetBal);
            }
            (notionalUsdg, effectivePriceE8) = IRwaSettlementVenue(intent.venue).quoteSellAsset(
                intent.targetAsset,
                intent.amountIn
            );
        }

        // 3. Validate EIP-712 mandate, optional Stylus Ed25519 enclave co-sign, epoch & trade caps
        (uint256 epochId, uint256 projectedEpochSpend) = _validateMandateAndAuth(
            mandate,
            ownerSignature,
            intent.intentNonce,
            notionalUsdg,
            intent.enclaveSignature,
            intent.enclavePubkey,
            msg.sender
        );

        // 4. Verify Merkle Policy Proof inside Stylus Risk-Kernel
        bytes32 leaf = computePolicyLeaf(block.chainid, intent.targetAsset, intent.venue, intent.assetClassTag);
        if (!IRiskKernel(riskKernel).verifyPolicyMerkleProof(mandate.policyMerkleRoot, leaf, intent.merkleProof)) {
            revert PolicyMerkleProofRejected(intent.targetAsset, intent.venue);
        }

        // 5. Evaluate 99% Parametric VaR, HWM Drawdown, TWAP/Exec Slippage & Concentration in Stylus Risk-Kernel
        (uint16[] memory weightsBps, uint256 projectedNavUsdg) = _computePostTradeWeights(
            intent.targetAsset,
            intent.isBuy,
            notionalUsdg,
            quotedAssetDelta
        );

        (
            bool approved,
            uint8 reasonCode,
            uint32 portfolioVarBps,
            uint32 drawdownBps,
            uint32 slippageBps,
            uint32 maxWeightObservedBps
        ) = IRiskKernel(riskKernel).evaluatePortfolioRisk(
            weightsBps,
            _covMatrixBps2,
            projectedNavUsdg,
            peakNavUsdg,
            effectivePriceE8,
            markPriceE8,
            twapPriceE8,
            mandate.maxVarBps,
            mandate.maxDrawdownBps,
            mandate.maxSlippageBps,
            mandate.maxAssetWeightBps
        );

        if (!approved) {
            revert RiskKernelRejected(
                reasonCode,
                portfolioVarBps,
                drawdownBps,
                slippageBps,
                maxWeightObservedBps
            );
        }

        // 6. Effects BEFORE external settlement interactions (strict CEI)
        usedIntentNonces[intent.intentNonce] = true;
        mandateEpochSpend[mandate.mandateId][epochId] = projectedEpochSpend;
        totalVolumeUsdg += notionalUsdg;
        totalExecutions += 1;

        // 7. Atomic RWA settlement with exact allowance reset
        if (intent.isBuy) {
            usdg.safeApprove(intent.venue, intent.amountIn);
            (amountOut, effectivePriceE8) = IRwaSettlementVenue(intent.venue).buyAsset(
                intent.targetAsset,
                intent.amountIn,
                intent.minAmountOut,
                address(this)
            );
            usdg.safeApprove(intent.venue, 0);
        } else {
            intent.targetAsset.safeApprove(intent.venue, intent.amountIn);
            (amountOut, effectivePriceE8) = IRwaSettlementVenue(intent.venue).sellAsset(
                intent.targetAsset,
                intent.amountIn,
                intent.minAmountOut,
                address(this)
            );
            intent.targetAsset.safeApprove(intent.venue, 0);
        }
        if (amountOut < intent.minAmountOut) {
            revert SettlementOutputBelowMin(amountOut, intent.minAmountOut);
        }

        // 8. Update Peak HWM NAV post-settlement
        uint256 postNav = computePortfolioNavUsdg();
        if (postNav > peakNavUsdg) {
            peakNavUsdg = postNav;
        }

        emit RebalanceExecuted(
            mandate.mandateId,
            intent.intentNonce,
            intent.targetAsset,
            intent.venue,
            intent.isBuy,
            notionalUsdg,
            intent.isBuy ? amountOut : intent.amountIn,
            effectivePriceE8,
            portfolioVarBps,
            drawdownBps,
            slippageBps
        );
    }

    /// @notice Direct Paxos USDG disbursement to Merkle-allowlisted counterparty under EIP-712 mandate + epoch cap.
    function executeUsdgSettlement(
        TreasuryMandate calldata mandate,
        bytes calldata ownerSignature,
        UsdgSettlementIntent calldata intent
    ) external nonReentrant {
        if (intent.recipient == address(0)) revert InvalidZeroAddress();
        uint256 usdgBal = IERC20(usdg).balanceOf(address(this));
        if (usdgBal < intent.amountUsdg) revert InsufficientUsdgBalance(intent.amountUsdg, usdgBal);

        (uint256 epochId, uint256 projectedEpochSpend) = _validateMandateAndAuth(
            mandate,
            ownerSignature,
            intent.intentNonce,
            intent.amountUsdg,
            intent.enclaveSignature,
            intent.enclavePubkey,
            msg.sender
        );

        bytes32 leaf = computePolicyLeaf(block.chainid, intent.recipient, intent.venueTag, intent.assetClassTag);
        if (!IRiskKernel(riskKernel).verifyPolicyMerkleProof(mandate.policyMerkleRoot, leaf, intent.merkleProof)) {
            revert PolicyMerkleProofRejected(intent.recipient, intent.venueTag);
        }

        usedIntentNonces[intent.intentNonce] = true;
        mandateEpochSpend[mandate.mandateId][epochId] = projectedEpochSpend;
        totalVolumeUsdg += intent.amountUsdg;
        totalExecutions += 1;

        usdg.safeTransfer(intent.recipient, intent.amountUsdg);

        emit UsdgSettlementExecuted(
            mandate.mandateId,
            intent.intentNonce,
            intent.recipient,
            intent.amountUsdg,
            projectedEpochSpend
        );
    }
}
