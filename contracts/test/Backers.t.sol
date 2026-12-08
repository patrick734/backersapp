// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {BackersFeeVault} from "../src/BackersFeeVault.sol";
import {Backers} from "../src/Backers.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Keeps 1% of every transfer.
contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 tax = value / 100;
            super._update(from, address(0xdead), tax);
            value -= tax;
        }
        super._update(from, to, value);
    }
}

/// A wallet that is a contract: it can refuse HYPE, or burn all the gas it's given.
contract Wallet {
    uint256 public mode; // 0 accept, 1 refuse, 2 burn gas

    function setMode(uint256 m) external {
        mode = m;
    }

    function exec(address to, uint256 value, bytes calldata data) external payable returns (bytes memory) {
        (bool ok, bytes memory ret) = to.call{value: value}(data);
        require(ok, "call failed");
        return ret;
    }

    receive() external payable {
        if (mode == 1) revert("no");
        if (mode == 2) {
            while (true) {}
        }
    }
}

contract BackersTest is Test {
    BackersFeeVault vault;
    Backers bk;
    Coin coin;

    address owner = makeAddr("owner");
    address maker = makeAddr("maker");
    address ben = makeAddr("ben");
    address cai = makeAddr("cai");
    address dee = makeAddr("dee");
    address stranger = makeAddr("stranger");

    function setUp() public {
        vault = new BackersFeeVault(owner, makeAddr("treasury"));
        bk = new Backers(owner, payable(address(vault)), 50);
        coin = new Coin();
        vm.deal(ben, 1000 ether);
        vm.deal(cai, 1000 ether);
        vm.deal(dee, 1000 ether);
    }

    function _plan1() internal pure returns (uint16[] memory p) {
        p = new uint16[](1);
        p[0] = 10_000;
    }

    function _plan3() internal pure returns (uint16[] memory p) {
        p = new uint16[](3);
        (p[0], p[1], p[2]) = (4000, 3000, 3000);
    }

    function _make(uint128 goal, uint16[] memory plan) internal returns (uint256) {
        vm.prank(maker);
        return bk.create(
            address(0), goal, uint40(block.timestamp + 10 days), plan, 3 days, "Community studio", "Gear and rent"
        );
    }

    function _pledge(uint256 id, address who, uint128 amount) internal {
        vm.prank(who);
        bk.pledge{value: amount}(id, amount);
    }

    function test_reachedTheGoalAllAtOnce() public {
        uint256 id = _make(10 ether, _plan1());
        _pledge(id, ben, 6 ether);
        _pledge(id, cai, 3 ether);
        _pledge(id, cai, 2 ether); // pledges add up
        Backers.Campaign memory c = bk.getCampaign(id);
        assertEq(c.raised, 11 ether);
        assertEq(c.backers, 2);
        assertEq(bk.pledged(id, cai), 5 ether);
        // Not before the deadline.
        vm.expectRevert(Backers.NotNow.selector);
        bk.release(id);
        vm.warp(c.deadline);
        // No more pledges or take-backs.
        vm.prank(dee);
        vm.expectRevert(Backers.NotNow.selector);
        bk.pledge{value: 1 ether}(id, 1 ether);
        vm.prank(ben);
        vm.expectRevert(Backers.NotNow.selector);
        bk.unpledge(id);
        vm.prank(stranger);
        bk.release(id);
        assertEq(maker.balance, 10.945 ether);
        assertEq(address(vault).balance, 0.055 ether);
        assertEq(address(bk).balance, 0);
        c = bk.getCampaign(id);
        assertEq(uint8(c.state), uint8(Backers.State.Done));
        assertEq(c.released, 11 ether);
        vm.prank(ben);
        vm.expectRevert(Backers.NotNow.selector);
        bk.refund(id);
        vm.expectRevert(Backers.NotNow.selector);
        bk.release(id);
        (address[] memory w, uint128[] memory a) = bk.getBackers(id, 0, 10);
        assertEq(w.length, 2);
        assertEq(w[1], cai);
        assertEq(a[1], 5 ether);
        assertEq(bk.backedBy(cai)[0], id);
        assertEq(bk.createdBy(maker)[0], id);
    }

    function test_missedTheGoalEveryoneGetsItAllBack() public {
        uint256 id = _make(10 ether, _plan1());
        _pledge(id, ben, 4 ether);
        _pledge(id, cai, 5 ether);
        vm.warp(block.timestamp + 10 days);
        vm.expectRevert(Backers.NotNow.selector);
        bk.release(id);
        assertEq(bk.refundable(id, ben), 4 ether);
        vm.prank(ben);
        assertEq(bk.refund(id), 4 ether);
        vm.prank(ben);
        vm.expectRevert(Backers.NothingOwed.selector);
        bk.refund(id);
        vm.prank(stranger);
        vm.expectRevert(Backers.NothingOwed.selector);
        bk.refund(id);
        vm.prank(cai);
        bk.refund(id);
        assertEq(ben.balance, 1000 ether);
        assertEq(cai.balance, 1000 ether);
        assertEq(address(bk).balance, 0);
        assertEq(bk.refundable(id, ben), 0);
    }

    function test_takingAPledgeBackBeforeTheDeadline() public {
        uint256 id = _make(10 ether, _plan1());
        _pledge(id, ben, 4 ether);
        vm.prank(cai);
        vm.expectRevert(Backers.NothingOwed.selector);
        bk.unpledge(id);
        vm.prank(ben);
        bk.unpledge(id);
        assertEq(ben.balance, 1000 ether);
        Backers.Campaign memory c = bk.getCampaign(id);
        assertEq(c.raised, 0);
        assertEq(c.backers, 0);
        _pledge(id, ben, 10 ether);
        c = bk.getCampaign(id);
        assertEq(c.backers, 1);
        (address[] memory w,) = bk.getBackers(id, 0, 10);
        assertEq(w.length, 1); // listed once
        assertEq(bk.backedBy(ben).length, 1);
        // The creator can't back their own campaign.
        vm.deal(maker, 1 ether);
        vm.prank(maker);
        vm.expectRevert(Backers.NotAllowed.selector);
        bk.pledge{value: 1 ether}(id, 1 ether);
        vm.prank(ben);
        vm.expectRevert(Backers.BadAmount.selector);
        bk.pledge{value: 1 ether}(id, 2 ether);
        vm.prank(ben);
        vm.expectRevert(Backers.BadAmount.selector);
        bk.pledge(id, 0);
    }

    function test_milestonesWithReviews() public {
        uint256 id = _make(10 ether, _plan3());
        _pledge(id, ben, 6 ether); // 60%
        _pledge(id, cai, 3 ether); // 30%
        _pledge(id, dee, 1 ether); // 10%
        vm.warp(block.timestamp + 10 days);
        bk.release(id); // part 1: 40%
        assertEq(maker.balance, 3.98 ether);
        // Nothing more without a request and a review.
        vm.expectRevert(Backers.NotNow.selector);
        bk.release(id);
        vm.prank(stranger);
        vm.expectRevert(Backers.NotAllowed.selector);
        bk.requestRelease(id, "Studio rented");
        vm.prank(maker);
        vm.expectRevert(Backers.BadText.selector);
        bk.requestRelease(id, "");
        vm.prank(maker);
        bk.requestRelease(id, "Studio rented, photos in the channel");
        vm.prank(maker);
        vm.expectRevert(Backers.NotNow.selector);
        bk.requestRelease(id, "again");
        // 40% object: not enough.
        vm.prank(cai);
        bk.object(id);
        vm.prank(cai);
        vm.expectRevert(Backers.NotNow.selector);
        bk.object(id);
        vm.prank(dee);
        bk.object(id);
        vm.prank(stranger);
        vm.expectRevert(Backers.NotAllowed.selector);
        bk.object(id);
        vm.expectRevert(Backers.NotNow.selector);
        bk.release(id); // review still open
        vm.warp(block.timestamp + 3 days);
        vm.prank(ben);
        vm.expectRevert(Backers.NotNow.selector);
        bk.object(id); // too late
        bk.release(id); // part 2: 30%
        assertEq(maker.balance, 3.98 ether + 2.985 ether);
        assertEq(bk.getCampaign(id).objections, 4 ether);

        // Part 3: ben alone holds 60% and objects; the campaign stops.
        vm.prank(maker);
        bk.requestRelease(id, "Gear ordered");
        assertEq(bk.getCampaign(id).objections, 0); // a fresh review
        vm.prank(ben);
        bk.object(id);
        vm.warp(block.timestamp + 3 days);
        bk.release(id);
        Backers.Campaign memory c = bk.getCampaign(id);
        assertEq(uint8(c.state), uint8(Backers.State.Stopped));
        assertEq(c.released, 7 ether);
        // Backers share the 3 HYPE not released, by their pledges.
        assertEq(bk.refundable(id, ben), 1.8 ether);
        vm.prank(ben);
        bk.refund(id);
        vm.prank(cai);
        bk.refund(id);
        vm.prank(dee);
        bk.refund(id);
        assertEq(ben.balance, 994 ether + 1.8 ether);
        assertEq(cai.balance, 997 ether + 0.9 ether);
        assertEq(dee.balance, 999 ether + 0.3 ether);
        assertEq(address(bk).balance, 0);
        assertEq(maker.balance, 6.965 ether);
        assertEq(address(vault).balance, 0.035 ether);
    }

    function test_cancelAndStop() public {
        uint256 id = _make(10 ether, _plan3());
        _pledge(id, ben, 5 ether);
        vm.prank(stranger);
        vm.expectRevert(Backers.NotAllowed.selector);
        bk.cancel(id);
        vm.prank(maker);
        bk.cancel(id);
        vm.prank(ben);
        vm.expectRevert(Backers.NotNow.selector);
        bk.pledge{value: 1 ether}(id, 1 ether);
        vm.prank(ben);
        bk.refund(id);
        assertEq(ben.balance, 1000 ether);

        // Past its deadline a campaign can't be cancelled.
        id = _make(10 ether, _plan3());
        _pledge(id, ben, 10 ether);
        vm.warp(block.timestamp + 10 days);
        vm.prank(maker);
        vm.expectRevert(Backers.NotNow.selector);
        bk.cancel(id);
        bk.release(id);
        // The creator can stop it any time, even during a review.
        vm.prank(maker);
        bk.requestRelease(id, "update");
        vm.prank(stranger);
        vm.expectRevert(Backers.NotNow.selector);
        bk.stop(id);
        vm.prank(maker);
        bk.stop(id);
        vm.prank(ben);
        assertEq(bk.refund(id), 6 ether);

        // Anyone, once the creator has gone quiet for 180 days.
        id = _make(10 ether, _plan3());
        _pledge(id, cai, 10 ether);
        vm.warp(block.timestamp + 10 days);
        bk.release(id);
        vm.warp(block.timestamp + 180 days - 1);
        vm.prank(stranger);
        vm.expectRevert(Backers.NotAllowed.selector);
        bk.stop(id);
        vm.warp(block.timestamp + 1);
        vm.prank(stranger);
        bk.stop(id);
        vm.prank(cai);
        assertEq(bk.refund(id), 6 ether);
        vm.prank(maker);
        vm.expectRevert(Backers.NotNow.selector);
        bk.stop(id);
    }

    function test_createRules() public {
        uint40 dl = uint40(block.timestamp + 10 days);
        uint16[] memory p = _plan3();
        vm.startPrank(maker);
        vm.expectRevert(Backers.BadAmount.selector);
        bk.create(address(0), 0, dl, p, 3 days, "t", "");
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(ben, 1, dl, p, 3 days, "t", ""); // not a token
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, uint40(block.timestamp), p, 3 days, "t", "");
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, uint40(block.timestamp + 91 days), p, 3 days, "t", "");
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, dl, new uint16[](0), 3 days, "t", "");
        uint16[] memory six = new uint16[](6);
        (six[0], six[1], six[2], six[3], six[4], six[5]) = (5000, 1000, 1000, 1000, 1000, 1000);
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, dl, six, 3 days, "t", "");
        uint16[] memory bad = new uint16[](2);
        (bad[0], bad[1]) = (5000, 4000);
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, dl, bad, 3 days, "t", "");
        (bad[0], bad[1]) = (10_000, 0);
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, dl, bad, 3 days, "t", "");
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, dl, p, 1 days, "t", ""); // review too short
        vm.expectRevert(Backers.BadTerms.selector);
        bk.create(address(0), 1, dl, p, 15 days, "t", "");
        vm.expectRevert(Backers.BadText.selector);
        bk.create(address(0), 1, dl, p, 3 days, "", "");
        vm.expectRevert(Backers.BadText.selector);
        bk.create(address(0), 1, dl, p, 3 days, string(new bytes(81)), "");
        vm.expectRevert(Backers.BadText.selector);
        bk.create(address(0), 1, dl, p, 3 days, "t", string(new bytes(601)));
        // One part needs no review period.
        uint256 id = bk.create(address(0), 1, dl, _plan1(), 0, string(new bytes(80)), string(new bytes(600)));
        assertEq(bk.getCampaign(id).reviewPeriod, 0);
        vm.stopPrank();
        vm.expectRevert(Backers.BadCampaign.selector);
        bk.getCampaign(1);
    }

    function test_tokenCampaignsHaveNoFee() public {
        coin.mint(ben, 100e18);
        vm.prank(maker);
        uint256 id = bk.create(address(coin), 50e18, uint40(block.timestamp + 1 days), _plan1(), 0, "Coin drive", "");
        vm.startPrank(ben);
        coin.approve(address(bk), 100e18);
        vm.expectRevert(Backers.BadAmount.selector);
        bk.pledge{value: 1}(id, 60e18);
        bk.pledge(id, 60e18);
        vm.stopPrank();
        vm.warp(block.timestamp + 1 days);
        bk.release(id);
        assertEq(coin.balanceOf(maker), 60e18);
        assertEq(address(vault).balance, 0);
    }

    function test_taxedTokenIsRefused() public {
        TaxCoin tax = new TaxCoin();
        tax.mint(ben, 100e18);
        vm.prank(maker);
        uint256 id = bk.create(address(tax), 50e18, uint40(block.timestamp + 1 days), _plan1(), 0, "Taxed", "");
        vm.startPrank(ben);
        tax.approve(address(bk), 100e18);
        vm.expectRevert(Backers.BadAmount.selector);
        bk.pledge(id, 60e18);
        vm.stopPrank();
    }

    function test_walletsThatRefuseOrBurnGasCantBlockAnything() public {
        Wallet m = new Wallet();
        Wallet b = new Wallet();
        vm.deal(address(b), 10 ether);
        m.exec(
            address(bk),
            0,
            abi.encodeCall(
                Backers.create, (address(0), 4 ether, uint40(block.timestamp + 1 days), _plan3(), 2 days, "t", "")
            )
        );
        vm.prank(address(b));
        bk.pledge{value: 4 ether}(0, 4 ether);
        _pledge(0, ben, 6 ether);
        vm.warp(block.timestamp + 1 days);
        m.setMode(2);
        bk.release(0);
        assertEq(bk.owed(address(m), address(0)), 3.98 ether);
        m.exec(address(bk), 0, abi.encodeCall(Backers.stop, (0)));
        b.setMode(1);
        vm.prank(address(b));
        bk.refund(0);
        assertEq(bk.owed(address(b), address(0)), 2.4 ether);
        address[] memory t = new address[](1);
        vm.expectRevert(Backers.TransferFailed.selector);
        bk.withdraw(address(m), t);
        m.setMode(0);
        b.setMode(0);
        bk.withdraw(address(m), t);
        bk.withdraw(address(b), t);
        assertEq(address(m).balance, 3.98 ether);
        assertEq(address(b).balance, 6 ether + 2.4 ether);
        vm.expectRevert(Backers.NothingOwed.selector);
        bk.withdraw(address(m), t);
        vm.prank(ben);
        bk.refund(0);
        assertEq(address(bk).balance, 0);
    }

    function test_feeIsFixedPerCampaign() public {
        uint256 a = _make(1 ether, _plan1());
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        bk.setFee(0);
        vm.prank(owner);
        vm.expectRevert(Backers.InvalidConfig.selector);
        bk.setFee(201);
        vm.prank(owner);
        bk.setFee(200);
        uint256 b = _make(1 ether, _plan1());
        assertEq(bk.getCampaign(a).feeBps, 50);
        assertEq(bk.getCampaign(b).feeBps, 200);
        _pledge(a, ben, 10 ether);
        _pledge(b, ben, 10 ether);
        vm.warp(block.timestamp + 10 days);
        bk.release(a);
        bk.release(b);
        assertEq(maker.balance, 9.95 ether + 9.8 ether);
        assertEq(address(vault).balance, 0.25 ether);
    }

    function testFuzz_everythingAddsUp(uint96[4] memory amounts, uint8 parts, uint8 stopAfter, uint16 fee, bool fails)
        public
    {
        parts = uint8(bound(parts, 1, 5));
        stopAfter = uint8(bound(stopAfter, 1, parts));
        fee = uint16(bound(fee, 0, 200));
        vm.prank(owner);
        bk.setFee(fee);
        uint16[] memory plan = new uint16[](parts);
        uint16 left = 10_000;
        for (uint256 i; i < parts; ++i) {
            plan[i] = i + 1 == parts ? left : uint16(10_000 / parts);
            left -= plan[i];
        }
        uint256 total;
        address[4] memory who;
        for (uint256 i; i < 4; ++i) {
            who[i] = address(uint160(0x10000 + i));
            uint128 a = uint128(bound(amounts[i], 1, type(uint96).max));
            total += a;
            vm.deal(who[i], a);
        }
        vm.prank(maker);
        uint256 id = bk.create(
            address(0),
            fails ? uint128(total + 1) : uint128(total),
            uint40(block.timestamp + 10 days),
            plan,
            2 days,
            "t",
            ""
        );
        for (uint256 i; i < 4; ++i) {
            vm.prank(who[i]);
            bk.pledge{value: who[i].balance}(id, uint128(who[i].balance));
        }
        vm.warp(block.timestamp + 10 days);
        uint256 released;
        if (!fails) {
            bk.release(id);
            for (uint256 k = 1; k < stopAfter; ++k) {
                vm.prank(maker);
                bk.requestRelease(id, "u");
                vm.warp(block.timestamp + 2 days);
                bk.release(id);
            }
            released = bk.getCampaign(id).released;
            if (stopAfter < parts) {
                vm.prank(maker);
                bk.stop(id);
            }
        }
        uint256 back;
        if (fails || stopAfter < parts) {
            for (uint256 i; i < 4; ++i) {
                vm.prank(who[i]);
                back += bk.refund(id);
            }
        }
        // What went out adds up to what came in, less at most a few wei of rounding left behind.
        assertEq(maker.balance + address(vault).balance, released);
        assertLe(released + back, total);
        assertLe(total - released - back, 4);
        assertEq(address(bk).balance, total - released - back);
    }
}
