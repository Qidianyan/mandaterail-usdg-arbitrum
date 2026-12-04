// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IRiskKernel} from "./interfaces/IRiskKernel.sol";

/// @title SolidityRiskEngine
/// @notice Pure-Solidity 1:1 consensus-equivalent implementation of `IRiskKernel`.
///         Serves two roles:
///         1) Deterministic EVM fallback for chains where Stylus WASM is not yet activated.
///         2) Exact apples-to-apples Solidity EVM vs Arbitrum Stylus Rust WASM gas benchmark.
contract SolidityRiskEngine is IRiskKernel {
    uint256 public constant MAX_PORTFOLIO_ASSETS = 8;
    uint256 public constant BPS_DENOM = 10_000;
    int256 public constant BPS_SQ_DENOM = 100_000_000;
    uint256 public constant Z_SCORE_99_E3 = 2_326;

    uint8 public constant REASON_OK = 0;
    uint8 public constant REASON_INVALID_WEIGHTS = 1;
    uint8 public constant REASON_CONCENTRATION_EXCEEDED = 2;
    uint8 public constant REASON_DRAWDOWN_BREACHED = 3;
    uint8 public constant REASON_ORACLE_TWAP_DEVIATION = 4;
    uint8 public constant REASON_SLIPPAGE_EXCEEDED = 5;
    uint8 public constant REASON_ZERO_ORACLE_PRICE = 6;
    uint8 public constant REASON_INVALID_COVARIANCE = 7;
    uint8 public constant REASON_VAR_EXCEEDED = 8;
    uint8 public constant REASON_INVALID_DIMENSIONS = 9;
    uint8 public constant REASON_NUMERIC_OVERFLOW = 10;

    function kernelVersion() external pure override returns (string memory) {
        return "SOLIDITY-MANDATERAIL-RISK-V2";
    }

    function _isqrt(uint256 n) internal pure returns (uint256) {
        if (n <= 1) return n;
        uint256 x0 = 1;
        uint256 r = n;
        if (r >= 0x100000000000000000000000000000000) { r >>= 128; x0 <<= 64; }
        if (r >= 0x10000000000000000) { r >>= 64; x0 <<= 32; }
        if (r >= 0x100000000) { r >>= 32; x0 <<= 16; }
        if (r >= 0x10000) { r >>= 16; x0 <<= 8; }
        if (r >= 0x100) { r >>= 8; x0 <<= 4; }
        if (r >= 0x10) { r >>= 4; x0 <<= 2; }
        if (r >= 0x4) { x0 <<= 1; }
        unchecked {
            x0 = (x0 + n / x0) >> 1;
            x0 = (x0 + n / x0) >> 1;
            x0 = (x0 + n / x0) >> 1;
            x0 = (x0 + n / x0) >> 1;
            x0 = (x0 + n / x0) >> 1;
            x0 = (x0 + n / x0) >> 1;
            x0 = (x0 + n / x0) >> 1;
            uint256 x1 = n / x0;
            return x0 < x1 ? x0 : x1;
        }
    }

    function _clampU32(uint256 v) internal pure returns (uint32) {
        return v > type(uint32).max ? type(uint32).max : uint32(v);
    }

    function _absDiff(uint256 a, uint256 b) internal pure returns (uint256) {
        return a >= b ? a - b : b - a;
    }

    function evaluatePortfolioRisk(
        uint16[] calldata weightsBps,
        int64[] calldata covMatrixBps2,
        uint256 currentNavUsdg,
        uint256 peakNavUsdg,
        uint256 executionPriceE8,
        uint256 oracleMarkPriceE8,
        uint256 oracleTwapPriceE8,
        uint16 maxVarBps,
        uint16 maxDrawdownBps,
        uint16 maxSlippageBps,
        uint16 maxAssetWeightBps
    )
        external
        pure
        override
        returns (
            bool approved,
            uint8 reasonCode,
            uint32 portfolioVarBps,
            uint32 drawdownBps,
            uint32 slippageBps,
            uint32 maxWeightObservedBps
        )
    {
        if (
            currentNavUsdg > type(uint128).max ||
            peakNavUsdg > type(uint128).max ||
            executionPriceE8 > type(uint128).max ||
            oracleMarkPriceE8 > type(uint128).max ||
            oracleTwapPriceE8 > type(uint128).max
        ) {
            return (false, REASON_NUMERIC_OVERFLOW, 0, 0, 0, 0);
        }

        uint256 n = weightsBps.length;
        if (n == 0 || n > MAX_PORTFOLIO_ASSETS || covMatrixBps2.length != n * n) {
            return (false, REASON_INVALID_DIMENSIONS, 0, 0, 0, 0);
        }

        uint256 weightSum = 0;
        uint32 maxRiskWeight = 0;
        for (uint256 i = 0; i < n; ++i) {
            uint32 w = uint32(weightsBps[i]);
            weightSum += w;
            if (i >= 1 && w > maxRiskWeight) {
                maxRiskWeight = w;
            }
        }
        maxWeightObservedBps = maxRiskWeight;

        if (weightSum != BPS_DENOM) {
            return (false, REASON_INVALID_WEIGHTS, 0, 0, 0, maxRiskWeight);
        }

        if (peakNavUsdg > 0 && currentNavUsdg < peakNavUsdg) {
            uint256 drop = peakNavUsdg - currentNavUsdg;
            uint256 scaled = drop > (type(uint128).max / BPS_DENOM) ? type(uint128).max : drop * BPS_DENOM;
            drawdownBps = _clampU32(scaled / peakNavUsdg);
        }

        if (executionPriceE8 == 0 || oracleMarkPriceE8 == 0 || oracleTwapPriceE8 == 0) {
            return (false, REASON_ZERO_ORACLE_PRICE, 0, drawdownBps, 0, maxRiskWeight);
        }

        uint32 twapDevBps;
        {
            uint256 d = _absDiff(oracleMarkPriceE8, oracleTwapPriceE8);
            uint256 scaled = d > (type(uint128).max / BPS_DENOM) ? type(uint128).max : d * BPS_DENOM;
            twapDevBps = _clampU32(scaled / oracleTwapPriceE8);
        }
        uint32 execSlipBps;
        {
            uint256 d = _absDiff(executionPriceE8, oracleMarkPriceE8);
            uint256 scaled = d > (type(uint128).max / BPS_DENOM) ? type(uint128).max : d * BPS_DENOM;
            execSlipBps = _clampU32(scaled / oracleMarkPriceE8);
        }
        slippageBps = twapDevBps >= execSlipBps ? twapDevBps : execSlipBps;

        // Quadratic form Q = w^T * Sigma * w
        int256 quadSum = 0;
        for (uint256 i = 0; i < n; ++i) {
            int256 wi = int256(uint256(weightsBps[i]));
            if (wi == 0) continue;
            uint256 rowOffset = i * n;
            for (uint256 j = 0; j < n; ++j) {
                int256 wj = int256(uint256(weightsBps[j]));
                if (wj == 0) continue;
                int256 cov = int256(covMatrixBps2[rowOffset + j]);
                quadSum += wi * wj * cov;
            }
        }

        if (quadSum < 0) {
            return (false, REASON_INVALID_COVARIANCE, 0, drawdownBps, slippageBps, maxRiskWeight);
        }

        uint256 varianceBps2 = uint256(quadSum / BPS_SQ_DENOM);
        uint256 sigmaBps = _isqrt(varianceBps2);
        if (sigmaBps > 0) {
            portfolioVarBps = _clampU32((sigmaBps * Z_SCORE_99_E3 + 999) / 1_000);
        }

        if (drawdownBps > maxDrawdownBps) {
            return (false, REASON_DRAWDOWN_BREACHED, portfolioVarBps, drawdownBps, slippageBps, maxRiskWeight);
        }
        if (twapDevBps > maxSlippageBps) {
            return (false, REASON_ORACLE_TWAP_DEVIATION, portfolioVarBps, drawdownBps, slippageBps, maxRiskWeight);
        }
        if (execSlipBps > maxSlippageBps) {
            return (false, REASON_SLIPPAGE_EXCEEDED, portfolioVarBps, drawdownBps, slippageBps, maxRiskWeight);
        }
        if (maxRiskWeight > maxAssetWeightBps) {
            return (false, REASON_CONCENTRATION_EXCEEDED, portfolioVarBps, drawdownBps, slippageBps, maxRiskWeight);
        }
        if (portfolioVarBps > maxVarBps) {
            return (false, REASON_VAR_EXCEEDED, portfolioVarBps, drawdownBps, slippageBps, maxRiskWeight);
        }

        return (true, REASON_OK, portfolioVarBps, drawdownBps, slippageBps, maxRiskWeight);
    }

    function verifyPolicyMerkleProof(
        bytes32 root,
        bytes32 leaf,
        bytes32[] calldata proof
    ) external pure override returns (bool valid) {
        bytes32 computed = leaf;
        uint256 len = proof.length;
        for (uint256 i = 0; i < len; ++i) {
            bytes32 sibling = proof[i];
            if (computed <= sibling) {
                computed = keccak256(abi.encodePacked(computed, sibling));
            } else {
                computed = keccak256(abi.encodePacked(sibling, computed));
            }
        }
        return computed == root;
    }

    /// @dev Ed25519 verification is offloaded to the Arbitrum Stylus Rust WASM coprocessor.
    function verifyEnclaveEd25519(
        bytes32,
        bytes calldata,
        bytes32
    ) external pure override returns (bool valid, address derivedSigner) {
        return (false, address(0));
    }
}
