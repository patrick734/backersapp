// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title Backers
 * @notice All-or-nothing crowdfunding. A creator sets a goal in HYPE or a token, a deadline and a release plan; backers
 *         pledge into this contract, not to the creator, and can take their pledge back until the deadline.
 *
 *         If the goal isn't reached by the deadline, every backer takes back their whole pledge. If it is, the money is
 *         released to the creator by the plan: all at once, or in up to five milestones. The first part is released
 *         when the campaign succeeds. For each later part the creator posts an update and backers get a review
 *         period: if backers holding at least half of what was raised object, the campaign stops and they share
 *         everything not yet released, in proportion to their pledges.
 *
 *         The creator can cancel during funding or stop the campaign later, returning what's unreleased the same way.
 *         If the creator goes quiet for `MAX_IDLE` with milestones left, anyone can stop it. Pledges are never locked
 *         by anyone's inaction.
 *
 *         The fee (`feeBps` when the campaign was made, 0.5% at launch, at most 2%) is taken only from HYPE as it's
 *         released to the creator, and goes to the fee vault. Refunds and token campaigns carry no fee. Payments a
 *         wallet won't accept wait in the contract for that wallet. The owner can change only the fee for campaigns
 *         made afterwards.
 */
contract Backers is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State {
        Funding, // taking pledges until the deadline (failed if it passes short of the goal)
        Active, // succeeded; releasing by the plan
        Stopped, // cancelled, stopped or voted down: backers take back what's unreleased
        Done // everything released

    }

    struct Campaign {
        address creator;
        address token; // address(0) = HYPE
        uint128 goal;
        uint128 raised; // pledges at the moment (fixed once the deadline passes)
        uint128 released; // to the creator, fee included
        uint128 objections; // pledge weight objecting in the current review
        uint40 createdAt;
        uint40 deadline;
        uint40 reviewEnds; // 0 when no review is open
        uint40 lastActionAt; // success, or the latest release
        uint40 endedAt; // stopped or done
        uint32 reviewPeriod;
        uint32 backers;
        uint16 feeBps;
        uint8 nextPart; // index in `plan` of the next part to release
        uint8 round; // reviews opened so far
        State state;
        uint16[] plan; // release parts in basis points of what's raised; they add up to 10,000
        string title;
        string about;
        string update; // the creator's latest update, posted with a release request
    }

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint256 public constant MAX_PARTS = 5;
    uint256 public constant MAX_FUNDING = 90 days;
    uint32 public constant MIN_REVIEW = 2 days;
    uint32 public constant MAX_REVIEW = 14 days;
    /// With milestones left and no release requested for this long, anyone can stop a campaign.
    uint256 public constant MAX_IDLE = 180 days;
    uint256 public constant MAX_TITLE = 80;
    uint256 public constant MAX_ABOUT = 600;
    uint256 public constant MAX_UPDATE = 280;
    address public constant HYPE = address(0);
    uint256 public constant PUSH_GAS = 50_000;

    address payable public immutable feeVault;
    uint16 public feeBps;

    Campaign[] private _campaigns;
    mapping(uint256 id => mapping(address backer => uint128)) public pledged;
    mapping(uint256 id => mapping(address backer => bool)) public refunded;
    /// The review round a backer last objected in (rounds count from 1, so 0 means never).
    mapping(uint256 id => mapping(address backer => uint8)) public objectedIn;
    mapping(uint256 id => address[]) private _backerList;
    mapping(address creator => uint256[]) private _createdBy;
    mapping(address backer => uint256[]) private _backedBy;
    mapping(uint256 id => mapping(address backer => bool)) private _listed;

    mapping(address wallet => mapping(address token => uint256)) public owed;

    event Created(
        uint256 indexed id,
        address indexed creator,
        address token,
        uint256 goal,
        uint256 deadline,
        uint16[] plan,
        uint32 reviewPeriod,
        uint16 feeBps,
        string title
    );
    event Pledged(uint256 indexed id, address indexed backer, uint256 amount, uint256 raised);
    event Unpledged(uint256 indexed id, address indexed backer, uint256 amount, uint256 raised);
    event ReleaseRequested(uint256 indexed id, uint8 part, uint256 reviewEnds, string update);
    event Objected(uint256 indexed id, address indexed backer, uint8 part, uint256 weight, uint256 objections);
    event Released(uint256 indexed id, uint8 part, uint256 amount, uint256 fee);
    event Stopped(uint256 indexed id, address indexed by, uint256 unreleased);
    event Refunded(uint256 indexed id, address indexed backer, uint256 amount);
    event Paid(address indexed wallet, address indexed token, uint256 amount, bool delivered);
    event Withdrawn(address indexed wallet, address indexed token, uint256 amount);
    event FeeSet(uint16 feeBps);

    error InvalidConfig();
    error BadCampaign();
    error BadTerms();
    error BadText();
    error BadAmount();
    error NotAllowed();
    error NotNow();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _setFee(feeBps_);
    }

    // ------------------------------------------------------------------ making

    /// @notice Starts a campaign. `plan` splits what's raised into release parts (basis points adding up to 10,000;
    ///         `[10000]` releases it all at once). With more than one part, backers get `reviewPeriod` to object
    ///         before each part after the first.
    function create(
        address token,
        uint128 goal,
        uint40 deadline,
        uint16[] calldata plan,
        uint32 reviewPeriod,
        string calldata title,
        string calldata about
    ) external returns (uint256 id) {
        if (goal == 0) revert BadAmount();
        if (token != HYPE && token.code.length == 0) revert BadTerms();
        if (deadline <= block.timestamp || deadline > block.timestamp + MAX_FUNDING) revert BadTerms();
        if (plan.length == 0 || plan.length > MAX_PARTS) revert BadTerms();
        _checkPlan(plan);
        if (plan.length > 1 && (reviewPeriod < MIN_REVIEW || reviewPeriod > MAX_REVIEW)) revert BadTerms();
        uint256 t = bytes(title).length;
        if (t == 0 || t > MAX_TITLE || bytes(about).length > MAX_ABOUT) revert BadText();

        id = _campaigns.length;
        Campaign storage c = _campaigns.push();
        c.creator = msg.sender;
        c.token = token;
        c.goal = goal;
        c.createdAt = uint40(block.timestamp);
        c.deadline = deadline;
        c.reviewPeriod = plan.length > 1 ? reviewPeriod : 0;
        c.feeBps = feeBps;
        c.plan = plan;
        c.title = title;
        c.about = about;
        _createdBy[msg.sender].push(id);
        _announce(id);
    }

    // ---------------------------------------------------------------- pledging

    /// @notice Pledges `amount` (send HYPE with the call, or approve the token first). Pledges add up.
    function pledge(uint256 id, uint128 amount) external payable nonReentrant {
        Campaign storage c = _get(id);
        if (c.state != State.Funding || block.timestamp >= c.deadline) revert NotNow();
        if (msg.sender == c.creator) revert NotAllowed();
        if (amount == 0) revert BadAmount();
        _take(c.token, amount);
        if (pledged[id][msg.sender] == 0) c.backers += 1;
        pledged[id][msg.sender] += amount;
        c.raised += amount;
        if (!_listed[id][msg.sender]) {
            _listed[id][msg.sender] = true;
            _backerList[id].push(msg.sender);
            _backedBy[msg.sender].push(id);
        }
        emit Pledged(id, msg.sender, amount, c.raised);
    }

    /// @notice Takes back your whole pledge, any time before the deadline.
    function unpledge(uint256 id) external nonReentrant {
        Campaign storage c = _get(id);
        if (c.state != State.Funding || block.timestamp >= c.deadline) revert NotNow();
        uint128 amount = pledged[id][msg.sender];
        if (amount == 0) revert NothingOwed();
        pledged[id][msg.sender] = 0;
        c.raised -= amount;
        c.backers -= 1;
        _pay(msg.sender, c.token, amount);
        emit Unpledged(id, msg.sender, amount, c.raised);
    }

    /// @notice The creator calls off a campaign before its deadline. Backers take their pledges back.
    function cancel(uint256 id) external {
        Campaign storage c = _get(id);
        if (msg.sender != c.creator) revert NotAllowed();
        if (c.state != State.Funding || block.timestamp >= c.deadline) revert NotNow();
        _stop(id, c);
    }

    // --------------------------------------------------------------- releasing

    /// @notice Releases the next part to the creator. Anyone can call it: the first part once the deadline has passed
    ///         with the goal reached; each later part once its review has ended without enough objections. If backers
    ///         holding at least half of what was raised objected, the campaign stops instead.
    function release(uint256 id) external nonReentrant {
        Campaign storage c = _get(id);
        if (c.state == State.Funding) {
            if (block.timestamp < c.deadline || c.raised < c.goal) revert NotNow();
            c.state = State.Active;
        } else if (c.state == State.Active) {
            if (c.reviewEnds == 0 || block.timestamp < c.reviewEnds) revert NotNow();
            c.reviewEnds = 0;
            if (uint256(c.objections) * 2 >= c.raised) {
                _stop(id, c);
                return;
            }
        } else {
            revert NotNow();
        }
        uint8 part = c.nextPart;
        uint256 amount =
            part + 1 == c.plan.length ? uint256(c.raised) - c.released : uint256(c.raised) * c.plan[part] / BPS;
        c.nextPart = part + 1;
        c.released += uint128(amount);
        c.lastActionAt = uint40(block.timestamp);
        if (c.nextPart == c.plan.length) {
            c.state = State.Done;
            c.endedAt = uint40(block.timestamp);
        }
        uint256 fee = c.token == HYPE ? amount * c.feeBps / BPS : 0;
        if (fee > 0) {
            (bool ok,) = feeVault.call{value: fee}("");
            if (!ok) revert TransferFailed();
        }
        _pay(c.creator, c.token, amount - fee);
        emit Released(id, part, amount, fee);
    }

    /// @notice The creator asks for the next part with an update on progress; backers then have the review period to
    ///         object.
    function requestRelease(uint256 id, string calldata update) external {
        Campaign storage c = _get(id);
        if (msg.sender != c.creator) revert NotAllowed();
        if (c.state != State.Active || c.reviewEnds != 0) revert NotNow();
        uint256 n = bytes(update).length;
        if (n == 0 || n > MAX_UPDATE) revert BadText();
        c.round += 1;
        c.objections = 0;
        c.reviewEnds = uint40(block.timestamp + c.reviewPeriod);
        c.update = update;
        emit ReleaseRequested(id, c.nextPart, c.reviewEnds, update);
    }

    /// @notice A backer objects to the part under review, with the weight of their pledge.
    function object(uint256 id) external {
        Campaign storage c = _get(id);
        if (c.state != State.Active || c.reviewEnds == 0 || block.timestamp >= c.reviewEnds) revert NotNow();
        uint128 weight = pledged[id][msg.sender];
        if (weight == 0) revert NotAllowed();
        if (objectedIn[id][msg.sender] == c.round) revert NotNow();
        objectedIn[id][msg.sender] = c.round;
        c.objections += weight;
        emit Objected(id, msg.sender, c.nextPart, weight, c.objections);
    }

    /// @notice Stops an active campaign so backers can take back what's unreleased: the creator at any time, anyone
    ///         once the creator has gone `MAX_IDLE` since the last release without asking for the next part.
    function stop(uint256 id) external {
        Campaign storage c = _get(id);
        if (c.state != State.Active) revert NotNow();
        if (msg.sender != c.creator) {
            if (c.reviewEnds != 0) revert NotNow();
            if (block.timestamp < uint256(c.lastActionAt) + MAX_IDLE) revert NotAllowed();
        }
        _stop(id, c);
    }

    /// @notice A backer takes back their share: the whole pledge if the campaign failed or was cancelled, or their
    ///         part of what's unreleased if it was stopped later.
    function refund(uint256 id) external nonReentrant returns (uint256 amount) {
        Campaign storage c = _get(id);
        bool failed = c.state == State.Funding && block.timestamp >= c.deadline && c.raised < c.goal;
        if (!failed && c.state != State.Stopped) revert NotNow();
        uint256 p = pledged[id][msg.sender];
        if (p == 0 || refunded[id][msg.sender]) revert NothingOwed();
        refunded[id][msg.sender] = true;
        amount = failed ? p : p * (uint256(c.raised) - c.released) / c.raised;
        _pay(msg.sender, c.token, amount);
        emit Refunded(id, msg.sender, amount);
    }

    /// @notice Withdraws what's waiting for `wallet` (payments its wallet didn't accept), to that wallet.
    function withdraw(address wallet, address[] calldata tokens) external nonReentrant {
        bool any;
        for (uint256 i; i < tokens.length; ++i) {
            uint256 amount = owed[wallet][tokens[i]];
            if (amount == 0) continue;
            owed[wallet][tokens[i]] = 0;
            if (!_tryTransfer(tokens[i], wallet, amount)) revert TransferFailed();
            emit Withdrawn(wallet, tokens[i], amount);
            any = true;
        }
        if (!any) revert NothingOwed();
    }

    // -------------------------------------------------------------------- reads

    function campaignCount() external view returns (uint256) {
        return _campaigns.length;
    }

    function getCampaign(uint256 id) public view returns (Campaign memory) {
        return _get(id);
    }

    function getCampaigns(uint256[] calldata ids) external view returns (Campaign[] memory out) {
        out = new Campaign[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = _get(ids[i]);
        }
    }

    /// @notice Backers of a campaign and their pledges, from `start`, at most `count`.
    function getBackers(uint256 id, uint256 start, uint256 count)
        external
        view
        returns (address[] memory wallets, uint128[] memory amounts)
    {
        _get(id);
        address[] storage all = _backerList[id];
        uint256 end = start + count > all.length ? all.length : start + count;
        uint256 n = end > start ? end - start : 0;
        wallets = new address[](n);
        amounts = new uint128[](n);
        for (uint256 i; i < n; ++i) {
            wallets[i] = all[start + i];
            amounts[i] = pledged[id][wallets[i]];
        }
    }

    function createdBy(address creator) external view returns (uint256[] memory) {
        return _createdBy[creator];
    }

    /// @notice Campaigns a wallet has pledged to (including ones it later took its pledge back from).
    function backedBy(address backer) external view returns (uint256[] memory) {
        return _backedBy[backer];
    }

    /// @notice What a backer would get back from `refund` right now (0 if nothing).
    function refundable(uint256 id, address backer) external view returns (uint256) {
        Campaign storage c = _get(id);
        uint256 p = pledged[id][backer];
        if (p == 0 || refunded[id][backer]) return 0;
        if (c.state == State.Funding && block.timestamp >= c.deadline && c.raised < c.goal) return p;
        if (c.state == State.Stopped) return p * (uint256(c.raised) - c.released) / c.raised;
        return 0;
    }

    function owedMany(address wallet, address[] calldata tokens) external view returns (uint256[] memory out) {
        out = new uint256[](tokens.length);
        for (uint256 i; i < tokens.length; ++i) {
            out[i] = owed[wallet][tokens[i]];
        }
    }

    // -------------------------------------------------------------------- owner

    /// @notice Changes the fee for campaigns made from now on. Existing ones keep theirs.
    function setFee(uint16 feeBps_) external onlyOwner {
        _setFee(feeBps_);
    }

    // ----------------------------------------------------------------- internal

    function _get(uint256 id) private view returns (Campaign storage) {
        if (id >= _campaigns.length) revert BadCampaign();
        return _campaigns[id];
    }

    function _checkPlan(uint16[] calldata plan) private pure {
        uint256 sum;
        for (uint256 i; i < plan.length; ++i) {
            if (plan[i] == 0) revert BadTerms();
            sum += plan[i];
        }
        if (sum != BPS) revert BadTerms();
    }

    function _announce(uint256 id) private {
        Campaign storage c = _campaigns[id];
        emit Created(id, c.creator, c.token, c.goal, c.deadline, c.plan, c.reviewPeriod, c.feeBps, c.title);
    }

    function _stop(uint256 id, Campaign storage c) private {
        c.state = State.Stopped;
        c.reviewEnds = 0;
        c.endedAt = uint40(block.timestamp);
        emit Stopped(id, msg.sender, uint256(c.raised) - c.released);
    }

    function _take(address token, uint256 amount) private {
        if (token == HYPE) {
            if (msg.value != amount) revert BadAmount();
        } else {
            if (msg.value != 0) revert BadAmount();
            uint256 before = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            // A token that takes a cut in transit would leave the campaign short of what its backers pledged.
            if (IERC20(token).balanceOf(address(this)) - before != amount) revert BadAmount();
        }
    }

    /// Tries to deliver; if the wallet won't take it, it waits in `owed` for them. HYPE is sent with limited gas and
    /// without copying what the wallet returns, so no wallet can block a release or a refund.
    function _pay(address to, address token, uint256 amount) private {
        if (amount == 0) return;
        bool ok;
        if (token == HYPE) {
            assembly ("memory-safe") {
                ok := call(PUSH_GAS, to, amount, 0, 0, 0, 0)
            }
        } else {
            ok = _tryTransfer(token, to, amount);
        }
        if (!ok) owed[to][token] += amount;
        emit Paid(to, token, amount, ok);
    }

    function _tryTransfer(address token, address to, uint256 amount) private returns (bool ok) {
        if (token == HYPE) {
            (ok,) = to.call{value: amount}("");
            return ok;
        }
        bytes memory ret;
        (ok, ret) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        return ok && (ret.length == 0 ? token.code.length != 0 : abi.decode(ret, (bool)));
    }

    function _setFee(uint16 feeBps_) private {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidConfig();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }
}
