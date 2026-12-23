import { liveQuery } from 'dexie';
import {
  ask,
  getConversation,
  isNousaiEnabled,
  NousaiError,
  sendFeedback,
  type ConversationThread,
  type Rating
} from './api';
import { db, deleteConversation, getTurns, type StoredConversation, type StoredTurn } from './db';
import { renderMarkdown, toSources } from './markdown';
import { renderSources } from './sources';

const messages = document.querySelector<HTMLElement>('[data-chat-messages]')!;
const empty = document.querySelector<HTMLElement>('[data-chat-empty]')!;
const notice = document.querySelector<HTMLElement>('[data-chat-notice]')!;
const form = document.querySelector<HTMLFormElement>('[data-chat-form]')!;
const input = form.querySelector<HTMLInputElement>('input[name="message"]')!;
const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const list = document.querySelector<HTMLUListElement>('[data-chat-list]');
const listEmpty = document.querySelector<HTMLElement>('[data-chat-list-empty]');
const deleteDialog = document.querySelector<HTMLDialogElement>('[data-chat-delete-dialog]');

const template = (name: string) =>
  document
    .querySelector<HTMLTemplateElement>(`template[data-chat-${name}-template]`)!
    .content.firstElementChild!.cloneNode(true) as HTMLElement;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requested = new URLSearchParams(location.search).get('c');
let conversationId = requested && UUID.test(requested) ? requested : undefined;
let pending = false;
let blocked = false;

const updateComposer = () => {
  input.disabled = submit.disabled = pending || blocked;
};

const showNotice = (text: string) => {
  notice.querySelector('[data-chat-notice-text]')!.textContent = `${text} `;
  messages.append(notice);
  notice.hidden = false;
  blocked = true;
  updateComposer();
};

const renderQuestion = (query: string) => {
  const question = template('question');
  question.querySelector('[data-chat-question]')!.textContent = query;
  return question;
};

const renderError = (message: string) => {
  const error = template('error');
  error.querySelector('[data-chat-error]')!.textContent = message;
  return error;
};

const setRating = (buttons: Iterable<HTMLButtonElement>, rating: Rating | null) => {
  for (const button of buttons) button.ariaPressed = String(button.dataset.rating === rating);
};

const renderAnswer = (turn: StoredTurn) => {
  const answer = template('answer');
  const content = answer.querySelector<HTMLElement>('[data-chat-answer]')!;
  // Code highlighting loads asynchronously; show the plain text until then.
  content.textContent = turn.answer;
  renderMarkdown(turn.answer, turn.documents)
    .then((fragment) => content.replaceChildren(fragment))
    .catch(console.error);

  const links = renderSources(toSources(turn.documents));
  const sources = answer.querySelector<HTMLElement>('[data-chat-sources]')!;
  sources.querySelector('[data-chat-source-list]')!.replaceChildren(...links);
  sources.hidden = links.length === 0;

  const buttons = [...answer.querySelectorAll<HTMLButtonElement>('[data-rating]')];
  setRating(buttons, turn.rating);
  for (const button of buttons) {
    button.addEventListener('click', async () => {
      const rating = button.dataset.rating as Rating;
      const previous = (await db.turns.get(turn.id))?.rating ?? null;
      if (rating === previous) return;
      setRating(buttons, rating);
      try {
        await sendFeedback(turn.conversationId, turn.id, rating);
        await db.turns.update(turn.id, { rating });
      } catch (error) {
        console.error(error);
        setRating(buttons, previous);
      }
    });
  }
  return answer;
};

const renderTurns = (turns: StoredTurn[]) => {
  empty.hidden = turns.length > 0;
  messages.replaceChildren(
    empty,
    ...turns.flatMap((turn) => [renderQuestion(turn.query), renderAnswer(turn)]),
    ...(notice.hidden ? [] : [notice])
  );
};

const toStoredTurns = (thread: ConversationThread, existing: StoredTurn[]) => {
  const ratings = new Map(existing.map(({ id, rating }) => [id, rating]));
  return thread.turns
    .filter((turn) => turn.status === 'completed')
    .map((turn): StoredTurn => ({
      id: turn.id,
      conversationId: thread.id,
      ordinal: turn.ordinal,
      query: turn.query,
      answer: turn.ai_summary,
      documents: turn.documents,
      rating: turn.feedback_rating ?? ratings.get(turn.id) ?? null,
      createdAt: Date.parse(turn.created_at)
    }));
};

/** Renders the stored conversation, then brings it up to date with NousAI. */
const loadConversation = async (id: string) => {
  // Fetch the thread while the local copy is read and rendered.
  const remote = getConversation(id);
  remote.catch(() => {}); // Handled below; avoids an unhandled rejection if the local read fails first.
  const [local, conversation] = await Promise.all([getTurns(id), db.conversations.get(id)]);
  renderTurns(local);
  if (conversation?.disabled) showNotice('This conversation has reached its limit.');

  try {
    const thread = await remote;
    const turns = toStoredTurns(thread, local);
    await db.transaction('rw', db.conversations, db.turns, () =>
      Promise.all([
        db.conversations.put({
          id,
          title: conversation?.title ?? thread.title ?? turns[0]?.query ?? '',
          createdAt: conversation?.createdAt ?? Date.parse(thread.created_at),
          updatedAt: conversation?.updatedAt ?? Date.parse(thread.updated_at),
          disabled: thread.disabled
        }),
        db.turns.bulkPut(turns)
      ])
    );

    const changed = turns.length !== local.length || turns.some((turn, index) => turn.id !== local[index]?.id);
    if (changed && !pending) renderTurns(turns);
    if (thread.disabled && !conversation?.disabled) showNotice('This conversation has reached its limit.');
  } catch (error) {
    if (error instanceof NousaiError && error.status === 404) {
      if (conversation) await db.conversations.update(id, { missing: true });
      showNotice('This conversation no longer exists.');
    } else if (!local.length) {
      console.error(error);
      messages.append(renderError('This conversation could not be loaded. Please try again later.'));
    }
  }
};

const send = async (query: string) => {
  pending = true;
  updateComposer();
  empty.hidden = true;
  const question = renderQuestion(query);
  const status = template('pending');
  messages.append(question, status);
  question.scrollIntoView({ behavior: 'smooth', block: 'start' });

  try {
    const response = await ask(query, conversationId);
    const id = response.conversation_id;
    if (!conversationId) {
      // Set before storing, so the sidebar marks the new conversation as current when it updates.
      conversationId = id;
      history.replaceState(null, '', `?c=${id}`);
    }
    const now = Date.now();
    const turn: StoredTurn = {
      id: response.turn_id,
      conversationId: id,
      ordinal: response.ordinal,
      query,
      answer: response.ai_summary,
      documents: response.documents,
      rating: null,
      createdAt: now
    };
    await db.transaction('rw', db.conversations, db.turns, async () => {
      const conversation = await db.conversations.get(id);
      await Promise.all([
        db.conversations.put({
          ...conversation,
          id,
          title: conversation?.title || query,
          createdAt: conversation?.createdAt ?? now,
          updatedAt: now
        } satisfies StoredConversation),
        db.turns.put(turn)
      ]);
    });
    status.replaceWith(renderAnswer(turn));
  } catch (error) {
    console.error(error);
    if (error instanceof NousaiError && error.disabled && conversationId) {
      status.remove();
      await db.conversations.update(conversationId, { disabled: true });
      showNotice('This conversation has reached its limit.');
    } else {
      status.replaceWith(
        renderError(error instanceof NousaiError ? error.message : 'Something went wrong. Please try again.')
      );
      // Let the visitor retry without retyping the question.
      input.value ||= query;
    }
  } finally {
    pending = false;
    updateComposer();
    if (!blocked) input.focus();
  }
};

/** Asks for confirmation in the sidebar's delete dialog; resolves to whether the visitor confirmed. */
const confirmDelete = (dialog: HTMLDialogElement, title: string) => {
  dialog.querySelector('[data-chat-delete-title]')!.textContent = title;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise<boolean>((resolve) =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'delete'), { once: true })
  );
};

const renderList = (items: StoredConversation[]) => {
  if (!list || !listEmpty || !deleteDialog) return;
  listEmpty.hidden = items.length > 0;
  list.replaceChildren(
    ...items.map(({ id, title: storedTitle }) => {
      const title = storedTitle || 'Untitled conversation';
      const item = template('list-item');
      const link = item.querySelector<HTMLAnchorElement>('[data-chat-link]')!;
      link.href = `/chat/?c=${id}`;
      if (id === conversationId) link.ariaCurrent = 'page';
      item.querySelector('[data-chat-title]')!.textContent = title;
      const remove = item.querySelector<HTMLButtonElement>('[data-chat-delete]')!;
      remove.ariaLabel = `Delete “${title}”`;
      remove.addEventListener('click', async () => {
        if (!(await confirmDelete(deleteDialog, title))) return;
        await deleteConversation(id);
        if (id === conversationId) location.assign('/chat/');
      });
      return item;
    })
  );
};

liveQuery(() => db.conversations.orderBy('updatedAt').reverse().toArray()).subscribe({
  next: renderList,
  error: console.error
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const query = input.value.trim();
  if (!query || pending || blocked) return;
  input.value = '';
  void send(query);
});

// Leaving mid-answer loses the answer, and for a new conversation the conversation itself.
addEventListener('beforeunload', (event) => {
  if (pending) event.preventDefault();
});

if (!isNousaiEnabled) {
  empty.querySelector('p')!.textContent = 'The AI assistant is not available right now.';
  blocked = true;
  updateComposer();
} else if (conversationId) {
  void loadConversation(conversationId);
} else {
  input.focus();
}
