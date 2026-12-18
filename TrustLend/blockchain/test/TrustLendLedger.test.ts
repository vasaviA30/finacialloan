import { expect } from "chai";
import { ethers } from "hardhat";

describe("TrustLendLedger", function () {
  it("records full simulated loan lifecycle and prevents duplicate disbursement & overpayment", async function () {
    const [, unauthorized] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("TrustLendLedger");
    const ledger = await Factory.deploy();
    await ledger.waitForDeployment();

    const code = "TL-2026-0001";
    const appHash = ethers.keccak256(ethers.toUtf8Bytes("app-v1"));
    const aiHash = ethers.keccak256(ethers.toUtf8Bytes("ai-v1"));
    const decHash = ethers.keccak256(ethers.toUtf8Bytes("dec-v1"));
    const disbHash = ethers.keccak256(ethers.toUtf8Bytes("disb-v1"));
    const repHash = ethers.keccak256(ethers.toUtf8Bytes("rep-1"));
    const closeHash = ethers.keccak256(ethers.toUtf8Bytes("close-1"));

    await expect(ledger.connect(unauthorized).recordApplication(code, appHash)).to.be.revertedWith(
      "TrustLend: unauthorized operator"
    );

    await ledger.recordApplication(code, appHash);
    expect(await ledger.verifyProof(code, "APPLICATION", appHash)).to.equal(true);
    expect(await ledger.verifyProof(code, "APPLICATION", ethers.keccak256(ethers.toUtf8Bytes("tampered")))).to.equal(false);

    await ledger.recordAIAssessment(code, aiHash);
    await ledger.recordLoanDecision(code, true, 10000000, 950, 12, decHash);
    await ledger.recordSimulatedDisbursement(code, disbHash);

    await expect(ledger.recordSimulatedDisbursement(code, disbHash)).to.be.reverted;

    await ledger.recordRepayment(code, "RCPT-001", 5000000, 10520000, repHash);
    await expect(ledger.recordRepayment(code, "RCPT-001", 1000, 10520000, repHash)).to.be.revertedWith(
      "TrustLend: duplicate repayment prevented"
    );
    await expect(ledger.recordRepayment(code, "RCPT-002", 6000000, 10520000, repHash)).to.be.revertedWith(
      "TrustLend: overpayment prevented"
    );

    await ledger.recordRepayment(code, "RCPT-002", 5520000, 10520000, repHash);
    await ledger.closeLoan(code, closeHash);
    const rec = await ledger.loans(await ledger.computeLoanKey(code));
    expect(rec.state).to.equal(6); // Completed
  });
});
