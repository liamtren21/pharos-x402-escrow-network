import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("ProtocolCore", (module) => {
  const treasury = module.getParameter("treasury");
  const worker = module.getParameter("worker");
  const expectedArtifactHash = module.getParameter("expectedArtifactHash");

  const manager = module.contract("JobManager", [treasury]);
  const assignment = module.contract("DirectHireAssignment", [worker]);
  const payment = module.contract("FixedPayment");
  const verifier = module.contract("StaticContentVerifier", [expectedArtifactHash]);
  const dispute = module.contract("DesignatedDispute");
  const bond = module.contract("FlatBond", [500, 250]);
  const fee = module.contract("FlatFee");
  const token = module.contract("MockERC20");

  return { manager, assignment, payment, verifier, dispute, bond, fee, token };
});
