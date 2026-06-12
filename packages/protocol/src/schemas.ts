import { isAddress, zeroAddress } from "viem";
import { z } from "zod";

import { jobTypes, verificationMethods } from "./types.js";

const bytes32Schema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/) as z.ZodType<`0x${string}`>;

const addressSchema = z
  .string()
  .refine((value) => isAddress(value), "Invalid address") as z.ZodType<
  `0x${string}`
>;

const paymentTokenSchema = addressSchema.refine(
  (value) => value.toLowerCase() !== zeroAddress,
  "Native/zero payment token is unsupported",
);

const decimalBigIntSchema = z
  .string()
  .regex(/^(0|[1-9]\d*)$/)
  .transform((value) => BigInt(value));

const positiveAmountSchema = decimalBigIntSchema.refine(
  (value) => value > 0n,
  "Payment amount must be positive",
);

const deadlineSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);

export const artifactRefSchema = z.object({
  blobId: z.string().min(1),
  contentHash: bytes32Schema,
  schema: z.string().min(1),
  accessPolicyHash: bytes32Schema,
});

export const jobTermsSchema = z
  .object({
    schema: z.literal("pharos.escrow.job.v1"),
    jobType: z.enum(jobTypes),
    verificationMethod: z.enum(verificationMethods),
    paymentToken: paymentTokenSchema,
    paymentAmount: positiveAmountSchema,
    clientBond: decimalBigIntSchema,
    workerBond: decimalBigIntSchema,
    workDeadline: deadlineSchema,
    challengeDeadlineSeconds: deadlineSchema,
    spec: artifactRefSchema,
  })
  .superRefine((terms, context) => {
    const expectedMethod =
      terms.jobType === "digital.audit.v1"
        ? "content.audit.v1"
        : "evm.transaction.v1";

    if (terms.verificationMethod !== expectedMethod) {
      context.addIssue({
        code: "custom",
        path: ["verificationMethod"],
        message: `${terms.jobType} requires ${expectedMethod}`,
      });
    }
  });
