import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("Release3A", (module) => {
  const treasury = module.getParameter("treasury");
  const arbitrator = module.getParameter("arbitrator");
  const worker = module.getParameter("worker");
  const expectedResultHash = module.getParameter("expectedResultHash");

  const manager = module.contract("JobManager", [treasury]);
  const registry = module.staticCall(manager, "registry");
  const vault = module.staticCall(manager, "vault");
  const receipts = module.staticCall(manager, "receipts");
  const assignment = module.contract("DirectHireAssignment", [worker]);
  const payment = module.contract("FixedPayment");
  const verifier = module.contract("StaticContentVerifier", [expectedResultHash]);
  const dispute = module.contract("MultisigDispute", [arbitrator]);
  const bond = module.contract("FlatBond", [500, 250]);
  const fee = module.contract("FlatFee");
  const token = module.contract("MockERC20");

  return {
    manager,
    assignment,
    payment,
    verifier,
    dispute,
    bond,
    fee,
    token,
  };
});
