/** The message to show for a failed call. */
export function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) {
    // A zod failure arrives as its JSON issue list: show the first message.
    try {
      const issues = JSON.parse(error.message) as Array<{ message?: string }>;
      if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
    } catch {
      // Not JSON: the message as it is.
    }
    return error.message;
  }
  return "That didn't work. Try again.";
}
