// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IPriceOracle {
    function getPrice(address asset)
        external
        view
        returns (uint256 markPriceE8, uint256 twapPriceE8, uint64 updatedAt);
}
