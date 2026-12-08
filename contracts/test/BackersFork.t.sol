// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {BackersFeeVault} from "../src/BackersFeeVault.sol";
import {Backers} from "../src/Backers.sol";

interface IJointly {
    function create(string calldata name, address[] calldata members, uint8 threshold) external returns (address);
}

interface IJointWallet {
    function proposeCall(address to, uint256 value, bytes calldata data, uint256 life, string calldata note)
        external
        returns (uint256);
    function approve(uint256 id, bool run) external;
}

/// On a fork of Elysium: a live 2-of-3 Jointly shared wallet runs a HYPE campaign in two parts and gets both
/// releases, and a $ROOM campaign misses its goal and its backers take their coins back.
/// Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract BackersFork -vv
contract BackersForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    IJointly constant JOINTLY = IJointly(0x89D9d5288fD0e095cc9785a5B93DA0FCA05725B7);

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function _run(IJointWallet w, address a, address b, address to, bytes memory data) internal {
        vm.prank(a);
        uint256 id = w.proposeCall(to, 0, data, 1 days, "");
        vm.prank(b);
        w.approve(id, true);
    }

    function test_backers() public {
        BackersFeeVault vault = new BackersFeeVault(address(this), makeAddr("treasury"));
        Backers bk = new Backers(address(this), payable(address(vault)), 50);

        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (makeAddr("a"), makeAddr("b"), makeAddr("c"));
        IJointWallet w = IJointWallet(JOINTLY.create("Club", m, 2));

        // The shared wallet opens a 10 HYPE campaign paid in two halves, with a 2-day review.
        uint16[] memory plan = new uint16[](2);
        (plan[0], plan[1]) = (5000, 5000);
        _run(
            w,
            m[0],
            m[1],
            address(bk),
            abi.encodeCall(
                Backers.create,
                (address(0), 10 ether, uint40(block.timestamp + 3 days), plan, 2 days, "Club house", "A roof")
            )
        );
        assertEq(bk.campaignCount(), 1);
        assertEq(bk.getCampaign(0).creator, address(w));

        address ben = makeAddr("ben");
        vm.deal(ben, 12 ether);
        vm.prank(ben);
        bk.pledge{value: 12 ether}(0, 12 ether);
        vm.warp(block.timestamp + 3 days);
        bk.release(0);
        assertEq(address(w).balance, 5.97 ether);

        _run(w, m[1], m[2], address(bk), abi.encodeCall(Backers.requestRelease, (0, "Roof is on")));
        vm.warp(block.timestamp + 2 days);
        bk.release(0);
        assertEq(address(w).balance, 11.94 ether);
        assertEq(address(vault).balance, 0.06 ether);
        assertEq(bk.owed(address(w), address(0)), 0);
        assertEq(uint8(bk.getCampaign(0).state), uint8(Backers.State.Done));
        console2.log("shared wallet got (HYPE e18):", address(w).balance);

        // A 1,000,000 $ROOM campaign that only reaches 700,000: both backers get theirs back.
        address ana = makeAddr("ana");
        vm.prank(ana);
        uint256 rid = bk.create(ROOM, 1_000_000 ether, uint40(block.timestamp + 1 days), plan, 3 days, "Room fund", "");
        address[2] memory who = [makeAddr("h1"), makeAddr("h2")];
        for (uint256 i; i < 2; ++i) {
            deal(ROOM, who[i], 350_000 ether);
            vm.startPrank(who[i]);
            IERC20(ROOM).approve(address(bk), type(uint256).max);
            bk.pledge(rid, 350_000 ether);
            vm.stopPrank();
        }
        vm.warp(block.timestamp + 1 days);
        vm.expectRevert(Backers.NotNow.selector);
        bk.release(rid);
        for (uint256 i; i < 2; ++i) {
            vm.prank(who[i]);
            bk.refund(rid);
            assertEq(IERC20(ROOM).balanceOf(who[i]), 350_000 ether);
        }
        assertEq(IERC20(ROOM).balanceOf(address(bk)), 0);
        assertEq(address(bk).balance, 0);
    }
}
