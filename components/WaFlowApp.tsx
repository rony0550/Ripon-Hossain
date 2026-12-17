'use client';

import { useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';
import { WORKSPACE_ID } from '@/lib/auth-access';
import { mergeAutomationConfig } from '@/lib/automation';
import { buildOrderRecord } from '@/lib/orders';
import { useAuth } from '@/components/AuthGate';
import Sidebar from '@/components/Sidebar';
import OverviewView from '@/components/OverviewView';
import OrdersView from '@/components/OrdersView';
import SimulatorView from '@/components/SimulatorView';
import InboxView from '@/components/InboxView';
import AgentStudioView from '@/components/AgentStudioView';
import KnowledgeBaseView from '@/components/KnowledgeBaseView';
import ConnectExportView from '@/components/ConnectExportView';
import { UI_STRINGS, type UiLang } from '@/lib/i18n';
import type {
  AgentConfig,
  CapturedOrderDraft,
  CatalogProduct,
  CatalogSourceConfig,
  CatalogSourceEntry,
  ChatMessage,
  ConversationThread,
  DashboardTab,
  OrderRecord,
  OrderStatus,
  ServerReadiness,
  StoreProfile,
  StoreType,
} from '@/lib/types';
import { DEFAULT_AGENT_CONFIG } from '@/lib/default-config';
import {
  downloadConfigBundle,
  loadActiveStoreId,
  loadConversations,
  loadStores,
  saveActiveStoreId,
  saveConversations,
  saveStores,
} from '@/lib/storage';
import {
  CheckCircle2,
  Globe,
  Inbox,
  LayoutDashboard,
  Menu,
  MessageSquare,
  MoreHorizontal,
  SlidersHorizontal,
  X,
} from 'lucide-react';

const CATALOG_PRODUCTS_KEY = 'waflow_catalog_products_v1';
const CATALOG_SOURCE_KEY = 'waflow_catalog_source_v1';
const ORDERS_STORAGE_KEY = 'waflow_orders_v1';

const INITIAL_STORE: StoreProfile = {
  id: 'default-store',
  storeType: 'E-Commerce',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...DEFAULT_AGENT_CONFIG,
};

function sanitizeFirestoreDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `rec_${Date.now()}`;
}

function stripUndefinedFields<T extends Record<string, unknown>>(
  obj: T
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export default function WaFlowApp() {
  const { user, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [uiLang, setUiLang] = useState<UiLang>('en');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Multi-store state (initialized deterministically for SSR, hydrated from localStorage on mount)
  const [stores, setStores] = useState<StoreProfile[]>([INITIAL_STORE]);
  const [activeStoreId, setActiveStoreId] = useState('default-store');

  const activeStore = stores.find((s) => s.id === activeStoreId) || stores[0];
  const agentConfig: AgentConfig = activeStore;

  // Conversations state (real Meta WhatsApp & Firestore threads only — no fake data)
  const [conversations, setConversations] = useState<ConversationThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const firestoreThreadIdsRef = useRef<Set<string>>(new Set());
  const selectedThreadIdRef = useRef<string | null>(null);
  selectedThreadIdRef.current = selectedThreadId;

  // Captured orders state
  const [orders, setOrders] = useState<OrderRecord[]>([]);

  // Universal spreadsheet sources & records
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);
  const [catalogSource, setCatalogSource] = useState<CatalogSourceConfig>({
    sheetUrl: '',
    autoSync: false,
    sources: [],
  });
  const catalogSourceRef = useRef<CatalogSourceConfig>(catalogSource);
  const catalogProductsRef = useRef<CatalogProduct[]>(catalogProducts);

  // Live server readiness
  const [readiness, setReadiness] = useState<ServerReadiness>({
    geminiConfigured: true,
    whatsappTokenConfigured: false,
    phoneNumberIdConfigured: false,
    verifyTokenConfigured: false,
    apiVersion: 'v21.0',
  });

  function showToast(message?: string) {
    if (!message) return;
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3500);
  }

  // Hydrate persisted state on client mount
  useEffect(() => {
    const savedStores = loadStores(DEFAULT_AGENT_CONFIG);
    const savedActiveId = loadActiveStoreId();
    if (savedStores.length > 0) {
      // Deduplicate by id safely in case legacy data had duplicates
      const seen = new Set<string>();
      const uniqueStores = savedStores.filter((s) => {
        if (seen.has(s.id)) return false;
        seen.add(s.id);
        return true;
      });
      setStores(uniqueStores);
      const validActive = uniqueStores.some((s) => s.id === savedActiveId)
        ? (savedActiveId as string)
        : uniqueStores[0].id;
      setActiveStoreId(validActive);
    }

    const savedThreads = loadConversations();
    if (savedThreads.length > 0) {
      setConversations(savedThreads);
      setSelectedThreadId(savedThreads[0].id);
    }

    try {
      const rawProducts = window.localStorage.getItem(CATALOG_PRODUCTS_KEY);
      if (rawProducts) {
        const parsed = JSON.parse(rawProducts) as CatalogProduct[];
        if (Array.isArray(parsed)) setCatalogProducts(parsed);
      }
      const rawSource = window.localStorage.getItem(CATALOG_SOURCE_KEY);
      if (rawSource) {
        const parsedSrc = JSON.parse(rawSource) as CatalogSourceConfig;
        if (parsedSrc && typeof parsedSrc === 'object') {
          setCatalogSource(parsedSrc);
        }
      }
      const rawOrders = window.localStorage.getItem(ORDERS_STORAGE_KEY);
      if (rawOrders) {
        const parsedOrders = JSON.parse(rawOrders) as OrderRecord[];
        if (Array.isArray(parsedOrders)) setOrders(parsedOrders);
      }
    } catch {
      // Ignore invalid localStorage payload
    }

    setHydrated(true);

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Persist stores, active store, conversations, orders, and catalog whenever updated after hydration
  useEffect(() => {
    if (!hydrated) return;
    saveStores(stores);
  }, [stores, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveActiveStoreId(activeStoreId);
  }, [activeStoreId, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveConversations(conversations);
  }, [conversations, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // Ignore storage quota errors
    }
  }, [orders, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        CATALOG_PRODUCTS_KEY,
        JSON.stringify(catalogProducts)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [catalogProducts, hydrated]);

  useEffect(() => {
    catalogSourceRef.current = catalogSource;
    catalogProductsRef.current = catalogProducts;
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        CATALOG_SOURCE_KEY,
        JSON.stringify(catalogSource)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [catalogSource, catalogProducts, hydrated]);

  // Fetch live readiness status and hydrate encrypted Router Mesh vault if needed
  useEffect(() => {
    let active = true;
    fetch('/api/whatsapp/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerReadiness | null) => {
        if (active && data && typeof data.geminiConfigured === 'boolean') {
          setReadiness(data);
        }
      })
      .catch(() => {
        // Keep defaults
      });

    async function hydrateVaultsAndStatus() {
      try {
        const idToken = user ? await user.getIdToken() : null;
        if (user && idToken) {
          // 1. Hydrate Router Mesh / Gemini encrypted vault
          const routerRes = await fetch('/api/ai-router', { cache: 'no-store' });
          const routerStatus = routerRes.ok
            ? ((await routerRes.json()) as {
                hasApiKey?: boolean;
                hasGeminiApiKey?: boolean;
              })
            : null;
          if (active && !routerStatus?.hasApiKey && !routerStatus?.hasGeminiApiKey) {
            const snap = await getDoc(doc(db, 'secrets', 'aiRouter'));
            if (snap.exists() && active) {
              const data = snap.data() as Record<string, unknown>;
              if (data.encryptedApiKey || data.encryptedGeminiApiKey) {
                await fetch('/api/ai-router', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'sync',
                    activeProvider: data.activeProvider,
                    enabled: data.enabled,
                    endpointUrl: data.endpointUrl,
                    model: data.model,
                    encryptedApiKey: data.encryptedApiKey,
                    apiKeyMasked: data.apiKeyMasked,
                    geminiModel: data.geminiModel,
                    encryptedGeminiApiKey: data.encryptedGeminiApiKey,
                    geminiApiKeyMasked: data.geminiApiKeyMasked,
                    updatedAt: data.updatedAt,
                  }),
                });
              }
            }
          }

          // 2. Hydrate Meta WhatsApp Business API encrypted vault
          const waVaultRes = await fetch('/api/whatsapp/vault', {
            headers: { Authorization: `Bearer ${idToken}` },
            cache: 'no-store',
          });
          const waVaultStatus = waVaultRes.ok
            ? ((await waVaultRes.json()) as { configured?: boolean })
            : null;
          if (active && !waVaultStatus?.configured) {
            const waSnap = await getDoc(doc(db, 'secrets', 'whatsapp'));
            if (waSnap.exists() && active) {
              const waData = waSnap.data() as Record<string, unknown>;
              if (waData.encryptedAccessToken || waData.encryptedVerifyToken) {
                await fetch('/api/whatsapp/vault', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                  },
                  body: JSON.stringify({
                    action: 'sync',
                    encryptedAccessToken: waData.encryptedAccessToken,
                    encryptedVerifyToken: waData.encryptedVerifyToken,
                    phoneNumberId: waData.phoneNumberId,
                    apiVersion: waData.apiVersion,
                    updatedAt: waData.updatedAt,
                  }),
                });
              }
            }
          }

          // 3. Sync active agentConfig to server webhook cache
          await fetch('/api/whatsapp/vault', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              action: 'sync-agent',
              agentConfig: activeStore,
            }),
          }).catch(() => undefined);
        }
      } catch {
        // Ignore if not configured yet
      }

      try {
        const statusRes = await fetch('/api/whatsapp/status', { cache: 'no-store' });
        if (statusRes.ok && active) {
          const data = (await statusRes.json()) as ServerReadiness;
          if (typeof data.geminiConfigured === 'boolean') {
            setReadiness(data);
          }
        }
      } catch {
        // Keep defaults
      }
    }

    if (user) {
      void hydrateVaultsAndStatus();
    }

    return () => {
      active = false;
    };
  }, [user, activeStore]);

  // Live Firestore subscriptions for Orders and WhatsApp Conversations
  const userUid = user?.uid ?? null;
  useEffect(() => {
    if (!userUid) return;

    const ordersQuery = query(
      collection(db, 'orders'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubOrders = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const liveOrders: OrderRecord[] = snapshot.docs.map((d) => {
          const raw = d.data() as Partial<OrderRecord>;
          return {
            id: d.id,
            orderNumber: raw.orderNumber || d.id.slice(0, 10),
            customerName: raw.customerName || 'Customer',
            phoneNumber: raw.phoneNumber || '',
            address: raw.address || '',
            productName: raw.productName || 'Order item',
            variant: raw.variant || '',
            quantity: typeof raw.quantity === 'number' ? raw.quantity : 1,
            price: raw.price || '',
            notes: raw.notes || '',
            status: raw.status || 'pending',
            source: raw.source || 'whatsapp',
            storeName: raw.storeName || '',
            threadId: raw.threadId || '',
            createdAt: raw.createdAt || new Date().toISOString(),
            updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
          };
        });
        setOrders(liveOrders);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    const sortByLatest = (list: ConversationThread[]) =>
      [...list].sort((a, b) => {
        const aMs = a.lastMessageIso
          ? Date.parse(a.lastMessageIso)
          : Date.parse(a.messages[a.messages.length - 1]?.sentAt || '') || 0;
        const bMs = b.lastMessageIso
          ? Date.parse(b.lastMessageIso)
          : Date.parse(b.messages[b.messages.length - 1]?.sentAt || '') || 0;
        return bMs - aMs;
      });

    const threadsQuery = query(collection(db, 'conversations'), limit(100));
    const unsubThreads = onSnapshot(
      threadsQuery,
      (snapshot) => {
        const liveIds = new Set<string>();
        const liveThreads: ConversationThread[] = snapshot.docs.map((d) => {
          liveIds.add(d.id);
          const raw = d.data() as Partial<ConversationThread>;
          return {
            id: d.id,
            customerName:
              raw.customerName || raw.phoneNumber || `+${d.id}`,
            phoneNumber: raw.phoneNumber || `+${d.id}`,
            waId: raw.waId || d.id,
            source: raw.source || 'meta_whatsapp',
            businessPhoneDisplay: raw.businessPhoneDisplay,
            phoneNumberId: raw.phoneNumberId,
            aiEnabled: raw.aiEnabled !== false,
            unreadCount: typeof raw.unreadCount === 'number' ? raw.unreadCount : 0,
            status: raw.status === 'resolved' ? 'resolved' : 'open',
            lastMessageAt: raw.lastMessageAt || '',
            lastMessageIso: raw.lastMessageIso,
            lastCustomerMessageIso: raw.lastCustomerMessageIso,
            messages: Array.isArray(raw.messages) ? raw.messages : [],
          };
        });
        firestoreThreadIdsRef.current = liveIds;
        const sorted = sortByLatest(liveThreads);
        setConversations(sorted);
        if (
          sorted.length > 0 &&
          (!selectedThreadIdRef.current ||
            !sorted.some((t) => t.id === selectedThreadIdRef.current))
        ) {
          setSelectedThreadId(sorted[0].id);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'conversations');
      }
    );

    let active = true;
    async function syncServerInboxToFirestore() {
      try {
        const idToken = await user?.getIdToken();
        if (!idToken || !active) return;
        const res = await fetch('/api/whatsapp/inbox', {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const payload = (await res.json()) as {
          threads?: ConversationThread[];
        };
        const serverThreads = Array.isArray(payload.threads)
          ? payload.threads
          : [];
        if (serverThreads.length === 0) return;

        const existingThreadsMap = new Map<string, ConversationThread>();
        const existingSnap = await getDocs(
          query(collection(db, 'conversations'), limit(100))
        ).catch(() => null);
        if (existingSnap) {
          existingSnap.docs.forEach((d) => {
            const raw = d.data() as Partial<ConversationThread>;
            existingThreadsMap.set(d.id, {
              id: d.id,
              customerName: raw.customerName || raw.phoneNumber || `+${d.id}`,
              phoneNumber: raw.phoneNumber || `+${d.id}`,
              waId: raw.waId || d.id,
              source: raw.source || 'meta_whatsapp',
              businessPhoneDisplay: raw.businessPhoneDisplay,
              phoneNumberId: raw.phoneNumberId,
              aiEnabled: raw.aiEnabled !== false,
              unreadCount:
                typeof raw.unreadCount === 'number' ? raw.unreadCount : 0,
              status: raw.status === 'resolved' ? 'resolved' : 'open',
              lastMessageAt: raw.lastMessageAt || '',
              lastMessageIso: raw.lastMessageIso,
              lastCustomerMessageIso: raw.lastCustomerMessageIso,
              messages: Array.isArray(raw.messages) ? raw.messages : [],
            });
          });
        }

        const mergedServerThreads: ConversationThread[] = [];
        for (const thread of serverThreads) {
          const safeId = sanitizeFirestoreDocId(thread.id);
          const existingDoc = existingThreadsMap.get(safeId);
          const msgByKey = new Map<string, ConversationThread['messages'][number]>();
          for (const m of existingDoc?.messages || []) {
            msgByKey.set(m.metaMessageId || m.id, m);
          }
          for (const m of thread.messages) {
            const key = m.metaMessageId || m.id;
            const prevMsg = msgByKey.get(key);
            msgByKey.set(key, prevMsg ? { ...prevMsg, ...m } : m);
          }
          const mergedMessages = Array.from(msgByKey.values())
            .sort((a, b) => {
              const aMs = a.sentAt ? Date.parse(a.sentAt) : 0;
              const bMs = b.sentAt ? Date.parse(b.sentAt) : 0;
              return aMs - bMs;
            })
            .slice(-100);

          const mergedThread: ConversationThread = {
            ...thread,
            id: safeId,
            messages: mergedMessages,
          };
          mergedServerThreads.push(mergedThread);

          const prevIso = existingDoc?.lastMessageIso || '';
          const nextIso = thread.lastMessageIso || '';
          const needsWrite =
            !existingDoc ||
            mergedMessages.length > existingDoc.messages.length ||
            nextIso > prevIso ||
            existingDoc.customerName !== thread.customerName;

          if (needsWrite) {
            await setDoc(
              doc(db, 'conversations', safeId),
              stripUndefinedFields({
                customerName: thread.customerName,
                phoneNumber: thread.phoneNumber,
                waId: thread.waId || safeId,
                source: thread.source || 'meta_whatsapp',
                businessPhoneDisplay: thread.businessPhoneDisplay,
                phoneNumberId: thread.phoneNumberId,
                aiEnabled: thread.aiEnabled,
                unreadCount: thread.unreadCount,
                status: thread.status,
                lastMessageAt: thread.lastMessageAt,
                lastMessageIso: thread.lastMessageIso,
                lastCustomerMessageIso: thread.lastCustomerMessageIso,
                messages: mergedMessages,
              }),
              { merge: true }
            ).catch(() => undefined);
          }
        }

        setConversations((prev) => {
          const byId = new Map<string, ConversationThread>();
          for (const t of prev) byId.set(t.id, t);
          for (const t of mergedServerThreads) {
            const existing = byId.get(t.id);
            if (!existing || t.messages.length >= existing.messages.length) {
              byId.set(t.id, t);
            }
          }
          const merged = sortByLatest(Array.from(byId.values()));
          if (merged.length > 0 && !selectedThreadIdRef.current) {
            setSelectedThreadId(merged[0].id);
          }
          return merged;
        });
      } catch {
        // Ignore transient sync error
      }
    }

    void syncServerInboxToFirestore();
    const handleFocus = () => {
      void syncServerInboxToFirestore();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncServerInboxToFirestore();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubOrders();
      unsubThreads();
    };
  }, [userUid, user]);

  // Hydrate catalog sources & records from Firestore (or push local cache to server memory)
  useEffect(() => {
    if (!hydrated) return;
    let active = true;

    async function warmServerCatalog(
      sources: CatalogSourceEntry[],
      records: CatalogProduct[],
      sheetUrl: string,
      autoSync: boolean
    ) {
      for (const entry of sources) {
        if (entry.kind === 'file') {
          const matching = records.filter(
            (r) => !r.sourceId || r.sourceId === entry.id
          );
          if (matching.length > 0) {
            await fetch('/api/catalog/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'save-file',
                source: entry,
                records: matching,
              }),
            }).catch(() => undefined);
          }
        }
      }
      if (sheetUrl.trim()) {
        await fetch('/api/catalog/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'toggle-auto-sync',
            sheetUrl: sheetUrl.trim(),
            autoSync,
          }),
        }).catch(() => undefined);
      }
    }

    async function syncCatalogState() {
      const localSource = catalogSourceRef.current;
      const localRecords = catalogProductsRef.current;

      if (!userUid) {
        if (
          (localSource.sources && localSource.sources.length > 0) ||
          localSource.sheetUrl.trim() ||
          localRecords.length > 0
        ) {
          await warmServerCatalog(
            localSource.sources || [],
            localRecords,
            localSource.sheetUrl,
            localSource.autoSync
          );
        }
        return;
      }

      try {
        const [srcSnap, recSnap] = await Promise.all([
          getDoc(doc(db, 'catalogSources', WORKSPACE_ID)),
          getDocs(query(collection(db, 'catalogProducts'), limit(500))),
        ]);

        if (!active) return;

        const remoteSrc = srcSnap.exists()
          ? (srcSnap.data() as Partial<CatalogSourceConfig>)
          : null;
        const remoteRecords: CatalogProduct[] = recSnap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            name: String(raw.name ?? ''),
            price: String(raw.price ?? ''),
            description: String(raw.description ?? ''),
            category:
              typeof raw.category === 'string' && raw.category
                ? raw.category
                : undefined,
            stock:
              typeof raw.stock === 'string' && raw.stock ? raw.stock : undefined,
            sku: typeof raw.sku === 'string' && raw.sku ? raw.sku : undefined,
            imageUrl:
              typeof raw.imageUrl === 'string' && raw.imageUrl
                ? raw.imageUrl
                : undefined,
            fields:
              raw.fields && typeof raw.fields === 'object'
                ? (raw.fields as Record<string, string>)
                : undefined,
            sourceId:
              typeof raw.sourceId === 'string' ? raw.sourceId : undefined,
            sourceName:
              typeof raw.sourceName === 'string' ? raw.sourceName : undefined,
            updatedAt:
              typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
          };
        });

        const hasRemote =
          remoteRecords.length > 0 ||
          Boolean(remoteSrc?.sheetUrl) ||
          (Array.isArray(remoteSrc?.sources) && remoteSrc.sources.length > 0);

        if (hasRemote) {
          const nextSource: CatalogSourceConfig = {
            sheetUrl:
              typeof remoteSrc?.sheetUrl === 'string'
                ? remoteSrc.sheetUrl
                : '',
            autoSync: Boolean(remoteSrc?.autoSync),
            lastSyncedAt:
              typeof remoteSrc?.lastSyncedAt === 'string'
                ? remoteSrc.lastSyncedAt
                : undefined,
            productCount: remoteRecords.length,
            sources: Array.isArray(remoteSrc?.sources)
              ? remoteSrc.sources
              : [],
          };
          setCatalogSource(nextSource);
          setCatalogProducts(remoteRecords);
          await warmServerCatalog(
            nextSource.sources || [],
            remoteRecords,
            nextSource.sheetUrl,
            nextSource.autoSync
          );
        } else if (
          localRecords.length > 0 ||
          (localSource.sources && localSource.sources.length > 0) ||
          localSource.sheetUrl.trim()
        ) {
          await setDoc(
            doc(db, 'catalogSources', WORKSPACE_ID),
            stripUndefinedFields({
              sheetUrl: localSource.sheetUrl,
              autoSync: localSource.autoSync,
              lastSyncedAt:
                localSource.lastSyncedAt || new Date().toISOString(),
              productCount: localRecords.length,
              sources: localSource.sources || [],
            })
          );
          for (let i = 0; i < localRecords.length; i += 400) {
            const batch = writeBatch(db);
            for (const rec of localRecords.slice(i, i + 400)) {
              batch.set(
                doc(db, 'catalogProducts', sanitizeFirestoreDocId(rec.id)),
                stripUndefinedFields({ ...rec })
              );
            }
            await batch.commit();
          }
          await warmServerCatalog(
            localSource.sources || [],
            localRecords,
            localSource.sheetUrl,
            localSource.autoSync
          );
        }
      } catch (err) {
        console.warn('Could not sync data sheets from Firestore:', err);
      }
    }

    void syncCatalogState();

    return () => {
      active = false;
    };
  }, [userUid, hydrated]);

  const userEmail = user?.email || 'admin@waflow.ai';
  const roleLabel = 'Owner';
  const allowedTabs: DashboardTab[] = [
    'overview',
    'orders',
    'simulator',
    'inbox',
    'agent',
    'knowledge',
    'connect',
  ];

  const syncConfigToFirestore = (cfg: AgentConfig) => {
    if (!user) return;
    const payload = {
      brandName: cfg.brandName,
      agentName: cfg.agentName,
      businessName: cfg.businessName,
      supportEmail: cfg.supportEmail,
      whatsappDisplayNumber: cfg.whatsappDisplayNumber,
      tone: cfg.tone,
      replyLanguage: cfg.replyLanguage,
      welcomeMessage: cfg.welcomeMessage,
      fallbackMessage: cfg.fallbackMessage,
      systemInstructions: cfg.systemInstructions,
      businessHours: cfg.businessHours,
      autoReplyEnabled: cfg.autoReplyEnabled,
      quickPrompts: cfg.quickPrompts,
      automation: mergeAutomationConfig(cfg.automation),
      updatedAt: new Date().toISOString(),
    };
    void setDoc(doc(db, 'agentConfigs', WORKSPACE_ID), payload, {
      merge: true,
    }).catch((err) => {
      console.warn('Could not sync agentConfig to Firestore:', err);
    });
    void user
      .getIdToken()
      .then((idToken) =>
        fetch('/api/whatsapp/vault', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            action: 'sync-agent',
            agentConfig: cfg,
          }),
        })
      )
      .catch(() => undefined);
  };

  const handleSelectStore = (storeId: string) => {
    setActiveStoreId(storeId);
    const matched = stores.find((s) => s.id === storeId);
    if (matched) syncConfigToFirestore(matched);
  };

  const handleAddStore = (newStore: StoreProfile) => {
    const normalizedStore: StoreProfile = {
      ...newStore,
      automation: mergeAutomationConfig(newStore.automation),
    };
    setStores((prev) => {
      if (prev.some((s) => s.id === normalizedStore.id)) return prev;
      return [...prev, normalizedStore];
    });
    setActiveStoreId(normalizedStore.id);
    syncConfigToFirestore(normalizedStore);
    showToast(
      uiLang === 'bn'
        ? `নতুন স্টোর "${normalizedStore.businessName}" তৈরি হয়েছে।`
        : `Created store "${normalizedStore.businessName}".`
    );
  };

  const handleDuplicateStore = (storeId: string) => {
    const newId = `store-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let duplicatedName = '';
    let duplicatedConfig: StoreProfile | null = null;
    setStores((prev) => {
      const target = prev.find((s) => s.id === storeId);
      if (!target) return prev;
      duplicatedName = `${target.businessName} (Copy)`;
      const duplicated: StoreProfile = {
        ...target,
        automation: mergeAutomationConfig(target.automation),
        id: newId,
        businessName: duplicatedName,
        updatedAt: new Date().toISOString(),
      };
      duplicatedConfig = duplicated;
      return [...prev, duplicated];
    });
    setActiveStoreId(newId);
    if (duplicatedConfig) syncConfigToFirestore(duplicatedConfig);
    if (duplicatedName) {
      showToast(
        uiLang === 'bn'
          ? `"${duplicatedName}" তৈরি হয়েছে।`
          : `Duplicated as "${duplicatedName}".`
      );
    }
  };

  const handleDeleteStore = (storeId: string) => {
    setStores((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((s) => s.id !== storeId);
      if (storeId === activeStoreId && next[0]) {
        setActiveStoreId(next[0].id);
        syncConfigToFirestore(next[0]);
      }
      return next;
    });
    showToast(uiLang === 'bn' ? 'স্টোরটি মুছে ফেলা হয়েছে।' : 'Store deleted.');
  };

  const handleSaveConfig = (
    nextConfig: AgentConfig,
    toastMessage?: string,
    storeType?: StoreType
  ) => {
    const normalizedAutomation = mergeAutomationConfig(nextConfig.automation);
    const updatedConfig: AgentConfig = {
      ...nextConfig,
      automation: normalizedAutomation,
    };
    setStores((prev) =>
      prev.map((s) =>
        s.id === activeStoreId
          ? {
              ...s,
              ...updatedConfig,
              storeType: storeType ?? s.storeType,
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );
    syncConfigToFirestore(updatedConfig);
    showToast(toastMessage);
  };

  const handleExportConfig = () => {
    downloadConfigBundle(agentConfig);
    showToast(
      uiLang === 'bn'
        ? 'এজেন্ট কনফিগারেশন ডাউনলোড হয়েছে।'
        : 'Agent configuration downloaded.'
    );
  };

  const handleSaveOrder = async (
    draft: CapturedOrderDraft,
    source: 'whatsapp' | 'simulator' | 'manual'
  ) => {
    const newOrder = buildOrderRecord(draft, {
      source,
      storeName: agentConfig.businessName,
      status: 'pending',
    });
    setOrders((prev) => [newOrder, ...prev]);

    if (user) {
      const path = `orders/${newOrder.id}`;
      try {
        await setDoc(doc(db, 'orders', newOrder.id), newOrder);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    showToast(
      uiLang === 'bn'
        ? `অর্ডার ${newOrder.orderNumber} সেভ হয়েছে।`
        : `Saved order ${newOrder.orderNumber}.`
    );
  };

  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    const target = orders.find((o) => o.id === orderId);
    const updatedAt = new Date().toISOString();
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status, updatedAt } : o))
    );

    if (user && target) {
      const path = `orders/${orderId}`;
      try {
        await updateDoc(doc(db, 'orders', orderId), {
          status,
          updatedAt,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }

    showToast(
      uiLang === 'bn'
        ? 'অর্ডারের স্ট্যাটাস আপডেট হয়েছে।'
        : 'Order status updated.'
    );
  };

  const handleDeleteOrder = async (orderId: string) => {
    setOrders((prev) => prev.filter((o) => o.id !== orderId));

    if (user) {
      const path = `orders/${orderId}`;
      try {
        await deleteDoc(doc(db, 'orders', orderId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }

    showToast(uiLang === 'bn' ? 'অর্ডারটি মুছে ফেলা হয়েছে।' : 'Order deleted.');
  };

  const syncCatalogSourceToFirestore = async (nextSrc: CatalogSourceConfig) => {
    setCatalogSource(nextSrc);
    if (!user) return;
    try {
      await setDoc(
        doc(db, 'catalogSources', WORKSPACE_ID),
        stripUndefinedFields({
          sheetUrl: nextSrc.sheetUrl,
          autoSync: nextSrc.autoSync,
          lastSyncedAt: nextSrc.lastSyncedAt || new Date().toISOString(),
          productCount: nextSrc.productCount ?? catalogProducts.length,
          sources: nextSrc.sources || [],
        })
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `catalogSources/${WORKSPACE_ID}`
      );
    }
  };

  const handleUpsertCatalogSourceRecords = async (
    entry: CatalogSourceEntry,
    records: CatalogProduct[],
    toastMsg?: string
  ) => {
    const taggedRecords: CatalogProduct[] = records.slice(0, 500).map((r) => ({
      ...r,
      sourceId: entry.id,
      sourceName: entry.name,
    }));

    const otherRecords = catalogProducts.filter(
      (r) => r.sourceId !== entry.id
    );
    const nextRecords = [...taggedRecords, ...otherRecords].slice(0, 500);

    const existingSources = catalogSource.sources || [];
    const otherSources = existingSources.filter((s) => s.id !== entry.id);
    const nextSources = [entry, ...otherSources];
    const nextSource: CatalogSourceConfig = {
      sheetUrl:
        entry.kind === 'sheet' && entry.url
          ? entry.url
          : catalogSource.sheetUrl,
      autoSync:
        entry.kind === 'sheet'
          ? Boolean(entry.autoSync)
          : catalogSource.autoSync,
      lastSyncedAt: entry.lastSyncedAt || new Date().toISOString(),
      productCount: nextRecords.length,
      sources: nextSources,
    };

    setCatalogProducts(nextRecords);
    setCatalogSource(nextSource);

    if (user) {
      try {
        const staleSnap = await getDocs(
          query(
            collection(db, 'catalogProducts'),
            where('sourceId', '==', entry.id),
            limit(500)
          )
        );
        if (!staleSnap.empty) {
          for (let i = 0; i < staleSnap.docs.length; i += 400) {
            const batch = writeBatch(db);
            staleSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
        for (let i = 0; i < taggedRecords.length; i += 400) {
          const batch = writeBatch(db);
          for (const rec of taggedRecords.slice(i, i + 400)) {
            batch.set(
              doc(db, 'catalogProducts', sanitizeFirestoreDocId(rec.id)),
              stripUndefinedFields({ ...rec })
            );
          }
          await batch.commit();
        }
        await setDoc(
          doc(db, 'catalogSources', WORKSPACE_ID),
          stripUndefinedFields({
            sheetUrl: nextSource.sheetUrl,
            autoSync: nextSource.autoSync,
            lastSyncedAt: nextSource.lastSyncedAt,
            productCount: nextRecords.length,
            sources: nextSources,
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'catalogProducts');
      }
    }

    showToast(toastMsg);
  };

  const handleRemoveCatalogSource = async (sourceId: string) => {
    const removed = (catalogSource.sources || []).find((s) => s.id === sourceId);
    const nextSources = (catalogSource.sources || []).filter(
      (s) => s.id !== sourceId
    );
    const nextRecords =
      sourceId === 'legacy_import'
        ? []
        : catalogProducts.filter((r) => r.sourceId !== sourceId);
    const nextSource: CatalogSourceConfig = {
      sheetUrl:
        removed?.kind === 'sheet' || sourceId === 'sheet_primary'
          ? ''
          : catalogSource.sheetUrl,
      autoSync:
        removed?.kind === 'sheet' || sourceId === 'sheet_primary'
          ? false
          : catalogSource.autoSync,
      lastSyncedAt: catalogSource.lastSyncedAt,
      productCount: nextRecords.length,
      sources: nextSources,
    };

    setCatalogProducts(nextRecords);
    setCatalogSource(nextSource);

    if (user) {
      try {
        const matchSnap = await getDocs(
          query(
            collection(db, 'catalogProducts'),
            where('sourceId', '==', sourceId),
            limit(500)
          )
        );
        if (!matchSnap.empty) {
          for (let i = 0; i < matchSnap.docs.length; i += 400) {
            const batch = writeBatch(db);
            matchSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
        await setDoc(
          doc(db, 'catalogSources', WORKSPACE_ID),
          stripUndefinedFields({
            sheetUrl: nextSource.sheetUrl,
            autoSync: nextSource.autoSync,
            lastSyncedAt: nextSource.lastSyncedAt || new Date().toISOString(),
            productCount: nextRecords.length,
            sources: nextSources,
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'catalogProducts');
      }
    }

    showToast(
      uiLang === 'bn' ? 'ফাইল/লিংক মুছে ফেলা হয়েছে।' : 'Data source removed.'
    );
  };

  const handleClearAllCatalog = async () => {
    const clearedSource: CatalogSourceConfig = {
      sheetUrl: '',
      autoSync: false,
      sources: [],
      productCount: 0,
    };
    setCatalogProducts([]);
    setCatalogSource(clearedSource);

    if (user) {
      try {
        const allSnap = await getDocs(
          query(collection(db, 'catalogProducts'), limit(500))
        );
        if (!allSnap.empty) {
          for (let i = 0; i < allSnap.docs.length; i += 400) {
            const batch = writeBatch(db);
            allSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
        await setDoc(doc(db, 'catalogSources', WORKSPACE_ID), {
          sheetUrl: '',
          autoSync: false,
          lastSyncedAt: new Date().toISOString(),
          productCount: 0,
          sources: [],
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'catalogProducts');
      }
    }

    showToast(
      uiLang === 'bn'
        ? 'সব ডাটা সোর্স মুছে ফেলা হয়েছে।'
        : 'All data sources cleared.'
    );
  };

  const unreadTotal = conversations.reduce((acc, c) => acc + c.unreadCount, 0);
  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const navStrings = UI_STRINGS[uiLang].nav;
  const isSecondaryTab =
    activeTab === 'orders' ||
    activeTab === 'knowledge' ||
    activeTab === 'connect';

  return (
    <div className="min-h-dvh bg-slate-50 flex overflow-x-hidden">
      <Sidebar
        brandName={agentConfig.brandName}
        businessName={agentConfig.businessName}
        userEmail={userEmail}
        roleLabel={roleLabel}
        uiLang={uiLang}
        allowedTabs={allowedTabs}
        activeTab={activeTab}
        unreadCount={unreadTotal}
        pendingOrdersCount={pendingOrdersCount}
        mobileOpen={mobileOpen}
        canExport={true}
        onSelectTab={setActiveTab}
        onCloseMobile={() => setMobileOpen(false)}
        onExportConfig={handleExportConfig}
        onSignOut={signOut}
      />

      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex h-11 w-11 items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <span className="text-sm font-semibold text-slate-900 truncate block max-w-[170px] sm:max-w-xs">
                {agentConfig.businessName}
              </span>
              <span className="text-[11px] text-slate-500 truncate block lg:hidden">
                {navStrings[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setUiLang(uiLang === 'en' ? 'bn' : 'en')}
              className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5 text-slate-400" />
              <span>{uiLang === 'en' ? 'বাংলা' : 'English'}</span>
            </button>
            <div className="h-8 w-8 rounded-full bg-emerald-100 text-emerald-800 font-semibold flex items-center justify-center text-xs shrink-0">
              {userEmail.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        {toast && (
          <div className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-5 lg:bottom-5 z-50 flex items-center justify-between gap-2.5 rounded-lg border border-emerald-200 bg-emerald-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
              <span className="truncate">{toast}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 text-emerald-200 hover:text-white cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-3.5 sm:p-6 pb-24 lg:pb-6">
          {activeTab === 'overview' && (
            <OverviewView
              config={agentConfig}
              conversations={conversations}
              readiness={readiness}
              catalogCount={catalogProducts.length}
              catalogSourcesCount={catalogSource.sources?.length ?? 0}
              ordersCount={orders.length}
              pendingOrdersCount={pendingOrdersCount}
              storesCount={stores.length}
              uiLang={uiLang}
              onNavigate={setActiveTab}
              onOpenThread={(id) => {
                setSelectedThreadId(id);
                setActiveTab('inbox');
              }}
              onToggleAutoReply={() => {
                const nextEnabled = !agentConfig.autoReplyEnabled;
                handleSaveConfig(
                  { ...agentConfig, autoReplyEnabled: nextEnabled },
                  uiLang === 'bn'
                    ? nextEnabled
                      ? 'অটো-রিপ্লাই চালু করা হয়েছে।'
                      : 'অটো-রিপ্লাই পজ করা হয়েছে।'
                    : nextEnabled
                    ? 'Auto-reply enabled.'
                    : 'Auto-reply paused.'
                );
              }}
            />
          )}
          {activeTab === 'orders' && (
            <OrdersView
              orders={orders}
              uiLang={uiLang}
              onUpdateStatus={handleUpdateOrderStatus}
              onDeleteOrder={handleDeleteOrder}
              onCreateManualOrder={(draft) => handleSaveOrder(draft, 'manual')}
              onNavigate={setActiveTab}
              onOpenThread={(id) => {
                setSelectedThreadId(id);
                setActiveTab('inbox');
              }}
            />
          )}
          {activeTab === 'simulator' && (
            <SimulatorView
              key={activeStoreId}
              config={agentConfig}
              catalogProducts={catalogProducts}
              catalogSource={catalogSource}
              uiLang={uiLang}
              onNavigate={setActiveTab}
              onOrderCaptured={(draft) => {
                void handleSaveOrder(draft, 'simulator');
              }}
            />
          )}
          {activeTab === 'inbox' && (
            <InboxView
              conversations={conversations}
              selectedThreadId={selectedThreadId}
              uiLang={uiLang}
              onNavigateConnect={() => setActiveTab('connect')}
              onSelectThread={(id) => {
                setSelectedThreadId(id);
                setConversations((prev) =>
                  prev.map((c) =>
                    c.id === id && c.unreadCount > 0 ? { ...c, unreadCount: 0 } : c
                  )
                );
                if (user) {
                  void user.getIdToken().then((idToken) =>
                    fetch('/api/whatsapp/inbox', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${idToken}`,
                      },
                      body: JSON.stringify({ threadId: id, unreadCount: 0 }),
                    })
                  ).catch(() => undefined);
                }
                if (user && firestoreThreadIdsRef.current.has(id)) {
                  void updateDoc(doc(db, 'conversations', id), {
                    unreadCount: 0,
                  }).catch((err) => {
                    console.warn('Could not mark thread read:', err);
                  });
                }
              }}
              onToggleAi={(id) => {
                const current = conversations.find((c) => c.id === id);
                const nextAi = current ? !current.aiEnabled : true;
                setConversations((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, aiEnabled: nextAi } : c))
                );
                if (user) {
                  void user.getIdToken().then((idToken) =>
                    fetch('/api/whatsapp/inbox', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${idToken}`,
                      },
                      body: JSON.stringify({ threadId: id, aiEnabled: nextAi }),
                    })
                  ).catch(() => undefined);
                }
                if (user && firestoreThreadIdsRef.current.has(id)) {
                  void updateDoc(doc(db, 'conversations', id), {
                    aiEnabled: nextAi,
                  }).catch((err) => {
                    console.warn('Could not toggle AI state in Firestore:', err);
                  });
                }
              }}
              onToggleResolved={(id) => {
                const current = conversations.find((c) => c.id === id);
                const nextStatus =
                  current?.status === 'open' ? 'resolved' : 'open';
                setConversations((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, status: nextStatus } : c))
                );
                if (user) {
                  void user.getIdToken().then((idToken) =>
                    fetch('/api/whatsapp/inbox', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${idToken}`,
                      },
                      body: JSON.stringify({ threadId: id, status: nextStatus }),
                    })
                  ).catch(() => undefined);
                }
                if (user && firestoreThreadIdsRef.current.has(id)) {
                  void updateDoc(doc(db, 'conversations', id), {
                    status: nextStatus,
                  }).catch((err) => {
                    console.warn('Could not update thread status:', err);
                  });
                }
              }}
              onSendHumanReply={(id, text) => {
                void (async () => {
                  const sentAt = new Date().toISOString();
                  const timestamp = new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const existingThread = conversations.find((c) => c.id === id);
                  const tempId = `m-${Date.now()}`;
                  const newMsg: ChatMessage = {
                    id: tempId,
                    role: 'human' as const,
                    text,
                    timestamp,
                    sentAt,
                    messageType: 'text',
                    deliveryStatus: 'sent' as const,
                  };
                  const nextMessages = existingThread
                    ? [...existingThread.messages, newMsg]
                    : [newMsg];

                  setConversations((prev) =>
                    prev.map((c) => {
                      if (c.id !== id) return c;
                      return {
                        ...c,
                        aiEnabled: false,
                        unreadCount: 0,
                        lastMessageAt: timestamp,
                        lastMessageIso: sentAt,
                        messages: nextMessages,
                      };
                    })
                  );

                  let finalMsg = newMsg;
                  if (user && existingThread) {
                    try {
                      const idToken = await user.getIdToken();
                      const res = await fetch('/api/whatsapp/send', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${idToken}`,
                        },
                        body: JSON.stringify({
                          to: existingThread.waId || existingThread.phoneNumber,
                          text,
                          threadId: id,
                        }),
                      });
                      const data = (await res.json()) as {
                        metaMessageId?: string;
                        error?: string;
                      };
                      if (!res.ok) {
                        showToast(
                          data.error ||
                            (uiLang === 'bn'
                              ? 'WhatsApp-এ মেসেজ পাঠানো যায়নি।'
                              : 'Could not send via Meta WhatsApp API.')
                        );
                      } else if (data.metaMessageId) {
                        finalMsg = {
                          ...newMsg,
                          metaMessageId: data.metaMessageId,
                        };
                      }
                    } catch {
                      showToast(
                        uiLang === 'bn'
                          ? 'WhatsApp-এ মেসেজ পাঠাতে সমস্যা হয়েছে।'
                          : 'Failed to dispatch reply to WhatsApp.'
                      );
                    }
                  }

                  const persistedMessages = existingThread
                    ? [...existingThread.messages, finalMsg]
                    : [finalMsg];

                  if (user) {
                    void setDoc(
                      doc(db, 'conversations', sanitizeFirestoreDocId(id)),
                      stripUndefinedFields({
                        customerName:
                          existingThread?.customerName ||
                          existingThread?.phoneNumber ||
                          id,
                        phoneNumber: existingThread?.phoneNumber || `+${id}`,
                        waId: existingThread?.waId || id,
                        source: existingThread?.source || 'meta_whatsapp',
                        businessPhoneDisplay: existingThread?.businessPhoneDisplay,
                        phoneNumberId: existingThread?.phoneNumberId,
                        aiEnabled: false,
                        unreadCount: 0,
                        status: existingThread?.status || 'open',
                        lastMessageAt: timestamp,
                        lastMessageIso: sentAt,
                        lastCustomerMessageIso:
                          existingThread?.lastCustomerMessageIso,
                        messages: persistedMessages.slice(-100),
                      }),
                      { merge: true }
                    ).catch((err) => {
                      console.warn('Could not save human reply in Firestore:', err);
                    });
                  }
                })();
              }}
            />
          )}
          {activeTab === 'agent' && (
            <AgentStudioView
              stores={stores}
              activeStoreId={activeStoreId}
              config={agentConfig}
              uiLang={uiLang}
              onSelectStore={handleSelectStore}
              onAddStore={handleAddStore}
              onDuplicateStore={handleDuplicateStore}
              onDeleteStore={handleDeleteStore}
              onSaveConfig={handleSaveConfig}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'knowledge' && (
            <KnowledgeBaseView
              items={agentConfig.knowledgeBase}
              catalogProducts={catalogProducts}
              catalogSource={catalogSource}
              uiLang={uiLang}
              onChangeItems={(nextKb, toastMessage) => {
                handleSaveConfig(
                  { ...agentConfig, knowledgeBase: nextKb },
                  toastMessage
                );
              }}
              onSaveCatalogSource={syncCatalogSourceToFirestore}
              onUpsertSourceRecords={handleUpsertCatalogSourceRecords}
              onRemoveCatalogSource={handleRemoveCatalogSource}
              onClearCatalog={handleClearAllCatalog}
            />
          )}
          {activeTab === 'connect' && (
            <ConnectExportView uiLang={uiLang} agentConfig={agentConfig} />
          )}
        </main>

        {/* Mobile Thumb-Zone Bottom Navigation Bar */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        >
          <div className="grid grid-cols-5 h-14">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                activeTab === 'overview' ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="h-5 w-5" />
              <span className="truncate max-w-[64px]">
                {uiLang === 'bn' ? 'হোম' : 'Home'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                activeTab === 'simulator' ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="h-5 w-5" />
              <span className="truncate max-w-[64px]">
                {uiLang === 'bn' ? 'টেস্ট' : 'Test'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('inbox')}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                activeTab === 'inbox' ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <div className="relative">
                <Inbox className="h-5 w-5" />
                {unreadTotal > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-mono font-semibold flex items-center justify-center tabular-nums">
                    {unreadTotal > 9 ? '9+' : unreadTotal}
                  </span>
                )}
              </div>
              <span className="truncate max-w-[64px]">{navStrings.inbox}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('agent')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                activeTab === 'agent' ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="h-5 w-5" />
              <span className="truncate max-w-[64px]">
                {uiLang === 'bn' ? 'স্টুডিও' : 'Studio'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                isSecondaryTab ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <MoreHorizontal className="h-5 w-5" />
              <span className="truncate max-w-[64px]">
                {uiLang === 'bn' ? 'আরও' : 'More'}
              </span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
