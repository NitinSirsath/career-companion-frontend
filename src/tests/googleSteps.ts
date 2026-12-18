import { fireEvent, screen } from '@testing-library/react';
import { GOOGLE_STEPS } from '../lib/googleWarning';

/**
 * Goes through the two steps that open before Google's Gmail screen, as a user does: "Next",
 * then "Continue to Google". Call it right after the click on a Connect Gmail button.
 */
export async function throughGoogleSteps() {
  fireEvent.click(await screen.findByRole('button', { name: GOOGLE_STEPS.why.next }));
  fireEvent.click(await screen.findByRole('button', { name: GOOGLE_STEPS.taps.go }));
}
