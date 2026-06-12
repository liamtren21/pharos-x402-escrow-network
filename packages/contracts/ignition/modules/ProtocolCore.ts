import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("ProtocolCore", (module) => {
  const serviceWallet = module.getParameter("serviceWallet");
  const expectedArtifactHash = module.getParameter("expectedArtifactHash");

  const manager = module.contract("JobManager", [serviceWallet]);
  const assignment = module.contract("DirectHireAssignment", [serviceWallet]);
  const payment = module.contract("FixedPayment");
  const verifier = module.contract("StaticContentVerifier", [expectedArtifactHash]);
  const dispute = module.contract("DesignatedDispute");
  const bond = module.contract("FlatBond", [500, 250]);
  const fee = module.contract("FlatFee");
  const token = module.contract("MockERC20");

  return { manager, assignment, payment, verifier, dispute, bond, fee, token };
});
