// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IRwaSettlementVenue {
    function quoteBuyAsset(address asset, uint256 usdgIn)
        external
        view
        returns (uint256 assetOut, uint256 effectivePriceE8);

    function quoteSellAsset(address asset, uint256 assetIn)
        external
        view
        returns (uint256 usdgOut, uint256 effectivePriceE8);

    function buyAsset(
        address asset,
        uint256 usdgIn,
        uint256 minAssetOut,
        address recipient
    ) external returns (uint256 assetOut, uint256 effectivePriceE8);

    function sellAsset(
        address asset,
        uint256 assetIn,
        uint256 minUsdgOut,
        address recipient
    ) external returns (uint256 usdgOut, uint256 effectivePriceE8);
}
