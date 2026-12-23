import { Dexie, type EntityTable } from 'dexie';
import type { NousaiDocument, Rating } from './api';

/**
 * Conversations live in the visitor's browser: the proxy deliberately doesn't list conversations, since NousAI would
 * return those of every visitor sharing the API key.
 */
export interface StoredConversation {
  /** The NousAI conversation id. */
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  /** The conversation reached its context limit and cannot take more turns. */
  disabled?: boolean;
  /** NousAI no longer knows the conversation. */
  missing?: boolean;
}

export interface StoredTurn {
  /** The NousAI turn id. */
  id: string;
  conversationId: string;
  ordinal: number;
  query: string;
  answer: string;
  documents: NousaiDocument[];
  rating: Rating | null;
  createdAt: number;
}

export const db = new Dexie('backlot-docs-chat') as Dexie & {
  conversations: EntityTable<StoredConversation, 'id'>;
  turns: EntityTable<StoredTurn, 'id'>;
};

db.version(1).stores({
  conversations: 'id, updatedAt',
  turns: 'id, conversationId, [conversationId+ordinal]'
});

export const getTurns = (conversationId: string) =>
  db.turns
    .where('[conversationId+ordinal]')
    .between([conversationId, Dexie.minKey], [conversationId, Dexie.maxKey])
    .toArray();

export const deleteConversation = (id: string) =>
  db.transaction('rw', db.conversations, db.turns, async () => {
    await db.turns.where('conversationId').equals(id).delete();
    await db.conversations.delete(id);
  });
