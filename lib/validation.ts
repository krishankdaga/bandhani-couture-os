import { z } from "zod";

/** An absolute http(s) URL. Rejects javascript:, data:, file: and other schemes that could run script if ever rendered as a link. */
export const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .url("Enter a valid URL")
  .refine((value) => /^https?:\/\//i.test(value), "Only http(s) links are allowed");
