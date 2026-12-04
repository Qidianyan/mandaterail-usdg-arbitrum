// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "./interfaces/IERC20.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";
import {IRwaSettlementVenue} from "./interfaces/IRwaSettlementVenue.sol";
import {SafeERC20Lib} from "./libraries/SafeERC20Lib.sol";

/// @title RwaSettlementVenue
/// @notice Atomic Paxos USDG (6-dec) <-> Robinhood Chain Tokenized Equity (18-dec) RFQ Settlement Desk.
///         Quotes and settles real ERC-20 liquidity at oracle mark price plus configurable spread bps.
contract RwaSettlementVenue is IRwaSettlementVenue {
    using SafeERC20Lib for address;

    error UnauthorizedVenueAdmin(address caller);
    error InvalidAmount();
    error InvalidOraclePrice();
    error SlippageLimitExceeded(uint256 actualOut, uint256 minOut);
    error InsufficientVenueLiquidity(address token, uint256 requested, uint256 available);

    address public immutable usdg;
    address public immutable oracle;
    address public admin;

    // Configurable execution spread in bps (can be positive or simulated adverse slippage)
    uint16 public spreadBps = 12; // 0.12% institutional RFQ spread

    event RwaTradeSettled(
        address indexed trader,
        address indexed asset,
        bool isBuy,
        uint256 usdgAmount,
        uint256 assetAmount,
        uint256 effectivePriceE8
    );
    event SpreadUpdated(uint16 newSpreadBps);

    constructor(address usdg_, address oracle_, address admin_) {
        usdg = usdg_;
        oracle = oracle_;
        admin = admin_ == address(0) ? msg.sender : admin_;
    }

    function setSpreadBps(uint16 newSpreadBps) external {
        if (msg.sender != admin) revert UnauthorizedVenueAdmin(msg.sender);
        spreadBps = newSpreadBps;
        emit SpreadUpdated(newSpreadBps);
    }

    function quoteBuyAsset(address asset, uint256 usdgIn)
        public
        view
        override
        returns (uint256 assetOut, uint256 effectivePriceE8)
    {
        if (usdgIn == 0) revert InvalidAmount();
        (uint256 markPriceE8, , ) = IPriceOracle(oracle).getPrice(asset);
        if (markPriceE8 == 0) revert InvalidOraclePrice();
        effectivePriceE8 = (markPriceE8 * (10_000 + uint256(spreadBps))) / 10_000;
        // usdgIn (1e6) * 1e20 / effectivePriceE8 (1e8) => 1e18 asset units
        assetOut = (usdgIn * 1e20) / effectivePriceE8;
    }

    function quoteSellAsset(address asset, uint256 assetIn)
        public
        view
        override
        returns (uint256 usdgOut, uint256 effectivePriceE8)
    {
        if (assetIn == 0) revert InvalidAmount();
        (uint256 markPriceE8, , ) = IPriceOracle(oracle).getPrice(asset);
        if (markPriceE8 == 0) revert InvalidOraclePrice();
        uint256 factor = spreadBps >= 10_000 ? 1 : (10_000 - uint256(spreadBps));
        effectivePriceE8 = (markPriceE8 * factor) / 10_000;
        // assetIn (1e18) * effectivePriceE8 (1e8) / 1e20 => 1e6 USDG units
        usdgOut = (assetIn * effectivePriceE8) / 1e20;
    }

    function buyAsset(
        address asset,
        uint256 usdgIn,
        uint256 minAssetOut,
        address recipient
    ) external override returns (uint256 assetOut, uint256 effectivePriceE8) {
        (assetOut, effectivePriceE8) = quoteBuyAsset(asset, usdgIn);
        if (assetOut < minAssetOut) revert SlippageLimitExceeded(assetOut, minAssetOut);
        uint256 available = IERC20(asset).balanceOf(address(this));
        if (available < assetOut) revert InsufficientVenueLiquidity(asset, assetOut, available);

        usdg.safeTransferFrom(msg.sender, address(this), usdgIn);
        asset.safeTransfer(recipient, assetOut);
        emit RwaTradeSettled(msg.sender, asset, true, usdgIn, assetOut, effectivePriceE8);
    }

    function sellAsset(
        address asset,
        uint256 assetIn,
        uint256 minUsdgOut,
        address recipient
    ) external override returns (uint256 usdgOut, uint256 effectivePriceE8) {
        (usdgOut, effectivePriceE8) = quoteSellAsset(asset, assetIn);
        if (usdgOut < minUsdgOut) revert SlippageLimitExceeded(usdgOut, minUsdgOut);
        uint256 available = IERC20(usdg).balanceOf(address(this));
        if (available < usdgOut) revert InsufficientVenueLiquidity(usdg, usdgOut, available);

        asset.safeTransferFrom(msg.sender, address(this), assetIn);
        usdg.safeTransfer(recipient, usdgOut);
        emit RwaTradeSettled(msg.sender, asset, false, usdgOut, assetIn, effectivePriceE8);
    }
}
