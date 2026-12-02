import prisma from "../src/config/prisma.js";

if (process.env.NODE_ENV === "production" || process.env.ALLOW_PURCHASE_V15_RESET !== "1") {
  throw new Error("Refusing Purchase V1.5 reset: require non-production NODE_ENV and ALLOW_PURCHASE_V15_RESET=1");
}

await prisma.$transaction(async (tx) => {
  await tx.purchaseReceiptItem.deleteMany();
  await tx.purchaseReceipt.deleteMany();
  await tx.purchaseApprovalCorrection.deleteMany();
  await tx.purchaseApproval.deleteMany();
  await tx.purchaseOrderChange.deleteMany();
  await tx.pOWorkOrderAllocation.deleteMany();
  await tx.purchaseOrderItem.deleteMany();
  await tx.purchaseOrderCharge.deleteMany();
  await tx.purchaseOrderPaymentTerm.deleteMany();
  await tx.purchaseOrder.deleteMany();
  await tx.purchaseDocumentSequence.deleteMany({ where: { document_type: "PO" } });
  // po-number-format (data.md → Reference check): the POI, POL, and fragrance sequences go with the POs.
  await tx.purchaseOrderNumberSequence.deleteMany();
});

console.log("Purchase V1.5 transactional data reset; master data was preserved.");
await prisma.$disconnect();
