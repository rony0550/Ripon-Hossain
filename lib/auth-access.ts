export const WORKSPACE_ID = 'primary';

// Default bootstrapped owner email
export const OWNER_EMAIL = 'ronyhossain0550@gmail.com';

export function isOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === OWNER_EMAIL.toLowerCase();
}
