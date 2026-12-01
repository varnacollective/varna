/** Logs never carry emails or phone numbers: "a***@example.com", "+91 9*******". */
export function maskContacts(text: string): string {
  return text
    .replace(/([^\s@<>"']{1})[^\s@<>"']*@([^\s@<>"']+)/g, "$1***@$2")
    .replace(/(\+?\d)[\d\s().-]{6,}\d/g, (m, first: string) => `${first}${"*".repeat(Math.max(0, m.length - first.length))}`);
}
