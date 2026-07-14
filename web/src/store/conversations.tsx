import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Api, type Category, type Conversation } from "../api";

/**
 * Conversations live above the pages, not inside Chat.
 *
 * The sidebar is now part of the app shell -- it is on screen while you are in AI
 * config or Settings too -- so it cannot read its list out of the Chat component's
 * state. But the two still have to agree: creating a conversation, or the backend
 * titling one from its first question, must show up in the sidebar immediately.
 * A small shared store is the honest way to express that; prop-drilling through the
 * shell would be worse.
 */
interface Store {
  conversations: Conversation[];
  categories: Category[];
  loading: boolean;
  scope: string; // category id used for the NEXT new conversation
  setScope: (id: string) => void;
  refresh: () => Promise<void>;
  add: (c: Conversation) => void;
  remove: (id: string) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function ConversationsProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState("");

  const refresh = useCallback(async () => {
    setConversations(await Api.conversations());
  }, []);

  useEffect(() => {
    void (async () => {
      const [convos, cats] = await Promise.all([Api.conversations(), Api.categories()]);
      setConversations(convos);
      setCategories(cats);
      setLoading(false);
    })();
  }, []);

  const add = useCallback((c: Conversation) => {
    setConversations((prev) => [c, ...prev]);
  }, []);

  const remove = useCallback(async (id: string) => {
    // Optimistic: the row disappears the moment you confirm, rather than after a
    // round trip to a database that may be 400ms away.
    setConversations((prev) => prev.filter((c) => c.id !== id));
    try {
      await Api.deleteConversation(id);
    } catch {
      setConversations(await Api.conversations()); // put it back if the delete failed
    }
  }, []);

  return (
    <Ctx.Provider
      value={{ conversations, categories, loading, scope, setScope, refresh, add, remove }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useConversations(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useConversations must be used inside ConversationsProvider");
  return ctx;
}
