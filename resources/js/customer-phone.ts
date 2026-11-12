export function customerPhoneError(value: string): string {
  if (!value) return "Enter a mobile number.";
  if (value.length > 25) return "Use up to 25 characters including formatting.";
  if (!/^\+?[0-9 ()-]+$/.test(value)) return "Use digits, an optional leading +, spaces, hyphens or parentheses.";
  const digits = value.replace(/[^0-9]/g, "").length;
  return digits < 7 || digits > 15 ? "Enter a phone number containing 7–15 digits." : "";
}
