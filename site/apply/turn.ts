/*
 * "Your turn" on the NorthList Apply pages (owner, 8 Dec 2026; mock MOCKS/apply-your-turn-mock.html).
 * Whenever the user must act, the page says so in one dark bar with an amber signal, and when only the chat
 * is left, the page turns into one large ask: type `done` in the AI chat. The AI never watches the page,
 * so these words are the only way the user learns that the chat waits for them.
 */

/** The bar under the page header. `text` is HTML from this code, never from the link. */
export const turnBar = (text: string) =>
  `<div class="turn" role="status"><span class="turn-tag"><i aria-hidden="true"></i>Your turn</span><span class="turn-text">${text}</span><span class="turn-go" aria-hidden="true"><b>←</b> AI chat</span></div>`;

/** The word to type, as it shows inside the bar's text. */
export const DONE_KEY = '<kbd>done</kbd>';

/** The large ask when only the chat is left. `lead` is HTML from this code. */
export const handoff = (lead: string) =>
  `<div class="handoff">
    <p class="handoff-go"><b aria-hidden="true">←</b> Your AI chat</p>
    <h2 class="handoff-title">Last step: tell your AI</h2>
    <p class="handoff-lead">${lead}</p>
    <div class="typebox"><span class="rip" aria-hidden="true"></span><span class="rip r2" aria-hidden="true"></span><span class="typebox-v">done</span><button type="button" class="typebox-copy" data-copy-done>Copy</button></div>
  </div>`;

/** The Copy button of the large ask: puts `done` on the clipboard for the chat box. */
export function wireCopy(root: HTMLElement) {
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-copy-done]');
    if (!b) return;
    const said = (text: string) => {
      b.textContent = text;
      setTimeout(() => (b.textContent = 'Copy'), 2000);
    };
    try {
      navigator.clipboard.writeText('done').then(
        () => said('Copied'),
        () => said('Type it'),
      );
    } catch {
      said('Type it');
    }
  });
}
