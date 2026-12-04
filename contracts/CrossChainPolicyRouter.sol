// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "./interfaces/IERC20.sol";
import {SafeERC20Lib} from "./libraries/SafeERC20Lib.sol";

interface IMandateRailVaultHook {
    function revokeMandateFromRouter(bytes32 mandateId) external;
}

/// @title CrossChainPolicyRouter
/// @notice Arbitrum (42161 / 421614) <-> Robinhood Chain (4663 / 46630) Cross-Chain USDG Settlement
///         & Global Agent Revocation Router aligned with Paxos USDG LayerZero OFT rails.
contract CrossChainPolicyRouter {
    using SafeERC20Lib for address;

    // Canonical Paxos USDG LayerZero OFT Bridge Addresses
    address public constant ARBITRUM_ONE_USDG_OFT = 0xC3274Ec3f772D8534575EaAd5231cf250a48b6b6;
    address public constant ROBINHOOD_MAINNET_USDG_OFT = 0x0d54755f5106BfdB43f7a35f5D49a23F940628d1;

    uint256 private constant SECP256K1N_HALF =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    bytes32 public constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    bytes32 public constant CROSS_CHAIN_REVOKE_TYPEHASH =
        keccak256(
            "CrossChainRevocation(uint256 srcChainId,uint256 dstChainId,bytes32 mandateId,bytes32 packetNonce,uint64 deadline)"
        );

    bytes32 private constant NAME_HASH = keccak256("MandateRailPolicyRouter");
    bytes32 private constant VERSION_HASH = keccak256("2");

    error UnauthorizedCaller(address caller);
    error InvalidZeroAddress();
    error PeerChainDisabled(uint256 chainId);
    error InvalidPeerRouter(uint256 chainId, address actual, address expected);
    error CrossChainEpochCapExceeded(uint256 projected, uint256 cap);
    error PacketAlreadyConsumed(bytes32 packetHash);
    error PacketExpired(uint64 deadline, uint64 nowTs);
    error InvalidOwnerSignature(address recovered);
    error ReentrancyDetected();

    struct PeerChainConfig {
        address remoteRouter;
        uint256 maxEpochBridgeUsdg;
        bool enabled;
    }

    address public immutable usdg;
    address public immutable vault;
    address public owner;
    address public guardian;

    uint64 public epochDurationSeconds = 86_400;
    uint256 public outboundNonce;
    uint256 private _lock = 1;

    mapping(uint256 => PeerChainConfig) public peerChains;
    mapping(uint256 => mapping(uint256 => uint256)) public chainEpochBridgedUsdg;
    mapping(bytes32 => bool) public consumedPackets;
    mapping(bytes32 => bool) public globallyRevokedMandates;

    event PeerChainConfigured(uint256 indexed remoteChainId, address remoteRouter, uint256 maxEpochBridgeUsdg, bool enabled);
    event CrossChainUsdgDispatched(
        bytes32 indexed packetId,
        uint256 indexed dstChainId,
        address indexed recipient,
        uint256 amountUsdg,
        uint256 outboundNonce
    );
    event CrossChainRevocationBroadcast(
        bytes32 indexed packetId,
        uint256 indexed dstChainId,
        bytes32 indexed mandateId,
        string reason
    );
    event CrossChainRevocationApplied(
        bytes32 indexed packetHash,
        uint256 indexed srcChainId,
        bytes32 indexed mandateId
    );

    modifier nonReentrant() {
        if (_lock != 1) revert ReentrancyDetected();
        _lock = 2;
        _;
        _lock = 1;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert UnauthorizedCaller(msg.sender);
        _;
    }

    modifier onlyOwnerOrGuardian() {
        if (msg.sender != owner && msg.sender != guardian) revert UnauthorizedCaller(msg.sender);
        _;
    }

    constructor(address owner_, address usdg_, address vault_) {
        if (usdg_ == address(0) || vault_ == address(0)) revert InvalidZeroAddress();
        owner = owner_ == address(0) ? msg.sender : owner_;
        guardian = owner;
        usdg = usdg_;
        vault = vault_;
    }

    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(EIP712_DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, block.chainid, address(this))
        );
    }

    function computeRevocationDigest(
        uint256 srcChainId,
        uint256 dstChainId,
        bytes32 mandateId,
        bytes32 packetNonce,
        uint64 deadline
    ) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(CROSS_CHAIN_REVOKE_TYPEHASH, srcChainId, dstChainId, mandateId, packetNonce, deadline)
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    function configurePeerChain(
        uint256 remoteChainId,
        address remoteRouter,
        uint256 maxEpochBridgeUsdg,
        bool enabled
    ) external onlyOwner {
        if (remoteRouter == address(0)) revert InvalidZeroAddress();
        peerChains[remoteChainId] = PeerChainConfig(remoteRouter, maxEpochBridgeUsdg, enabled);
        emit PeerChainConfigured(remoteChainId, remoteRouter, maxEpochBridgeUsdg, enabled);
    }

    /// @notice Locks Paxos USDG for cross-chain LayerZero OFT settlement to Robinhood Chain / Arbitrum
    ///         under strict per-epoch cross-chain transfer caps.
    function dispatchCrossChainUsdg(
        uint256 dstChainId,
        address recipient,
        uint256 amountUsdg
    ) external onlyOwnerOrGuardian nonReentrant returns (bytes32 packetId) {
        if (recipient == address(0) || amountUsdg == 0) revert InvalidZeroAddress();
        PeerChainConfig memory cfg = peerChains[dstChainId];
        if (!cfg.enabled) revert PeerChainDisabled(dstChainId);

        uint256 epochId = block.timestamp / epochDurationSeconds;
        uint256 projected = chainEpochBridgedUsdg[dstChainId][epochId] + amountUsdg;
        if (projected > cfg.maxEpochBridgeUsdg) {
            revert CrossChainEpochCapExceeded(projected, cfg.maxEpochBridgeUsdg);
        }

        chainEpochBridgedUsdg[dstChainId][epochId] = projected;
        uint256 nonce = ++outboundNonce;
        packetId = keccak256(abi.encode(block.chainid, dstChainId, address(this), recipient, amountUsdg, nonce));

        usdg.safeTransferFrom(msg.sender, address(this), amountUsdg);
        emit CrossChainUsdgDispatched(packetId, dstChainId, recipient, amountUsdg, nonce);
    }

    /// @notice Freezes a compromised AI Agent mandate locally AND emits a deterministic cross-chain revocation packet.
    function broadcastGlobalRevocation(
        uint256 dstChainId,
        bytes32 mandateId,
        string calldata reason
    ) external onlyOwnerOrGuardian nonReentrant returns (bytes32 packetId) {
        PeerChainConfig memory cfg = peerChains[dstChainId];
        if (!cfg.enabled) revert PeerChainDisabled(dstChainId);

        globallyRevokedMandates[mandateId] = true;
        IMandateRailVaultHook(vault).revokeMandateFromRouter(mandateId);

        uint256 nonce = ++outboundNonce;
        packetId = keccak256(abi.encode(block.chainid, dstChainId, address(this), mandateId, nonce));
        emit CrossChainRevocationBroadcast(packetId, dstChainId, mandateId, reason);
    }

    /// @notice Receives a signed cross-chain revocation envelope from the paired Arbitrum / Robinhood Chain router
    ///         and atomically revokes the mandate on the local MandateRailVault.
    function receiveCrossChainRevocation(
        uint256 srcChainId,
        address srcRouter,
        bytes32 mandateId,
        bytes32 packetNonce,
        uint64 deadline,
        bytes calldata ownerSignature
    ) external nonReentrant {
        PeerChainConfig memory cfg = peerChains[srcChainId];
        if (!cfg.enabled) revert PeerChainDisabled(srcChainId);
        if (cfg.remoteRouter != srcRouter) revert InvalidPeerRouter(srcChainId, srcRouter, cfg.remoteRouter);
        if (block.timestamp > deadline) revert PacketExpired(deadline, uint64(block.timestamp));

        bytes32 packetHash = keccak256(
            abi.encode(srcChainId, block.chainid, srcRouter, mandateId, packetNonce)
        );
        if (consumedPackets[packetHash]) revert PacketAlreadyConsumed(packetHash);

        bytes32 digest = computeRevocationDigest(srcChainId, block.chainid, mandateId, packetNonce, deadline);
        address recovered = _recoverEcdsa(digest, ownerSignature);
        if (recovered == address(0) || recovered != owner) {
            revert InvalidOwnerSignature(recovered);
        }

        consumedPackets[packetHash] = true;
        globallyRevokedMandates[mandateId] = true;
        IMandateRailVaultHook(vault).revokeMandateFromRouter(mandateId);

        emit CrossChainRevocationApplied(packetHash, srcChainId, mandateId);
    }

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
}
