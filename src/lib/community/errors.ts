/** What a reader is told when something goes wrong. The database raises most of these codes by name. */
const MESSAGES = {
  not_signed_in: 'Sign in first.',
  not_member: 'Choose a public name first.',
  blocked: 'This account can no longer vote or comment.',
  bad_name: 'Use 3 to 24 letters and numbers, with one space between words.',
  name_taken: 'That name is taken. Try another one.',
  too_young: 'You need to be 13 or older to join.',
  bad_request: "That didn't work. Reload the page and try again.",
  too_many: "You've reached the limit for now. Try again later.",
  comments_paused: 'Comments are paused right now. What you wrote stays here, so you can try again later.',
  votes_paused: 'Voting is paused right now. Try again later.',
  joining_paused: "We aren't taking new members right now. Try again later.",
  bad_email: "That email address doesn't look right.",
  inbox_full: 'Our inbox is full right now. Try again later.',
  not_reviewer: "This page is only for the site's owner.",
  cancelled: "Sign-in was cancelled, so you're not signed in.",
  unavailable: "We can't reach the service right now. Try again in a few minutes.",
} as const;
export type Code = keyof typeof MESSAGES;

export class CommunityError extends Error {
  code: Code;
  constructor(code: string) {
    const known = code in MESSAGES ? (code as Code) : 'unavailable';
    super(MESSAGES[known]);
    this.code = known;
  }
}

export const message = (code: string): string => new CommunityError(code).message;
