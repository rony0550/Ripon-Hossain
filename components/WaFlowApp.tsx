'use client';

import { useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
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
  ConversationThread,
  DashboardTab,
  OrderRecord,
  OrderStatus,
  ServerReadiness,
  StoreProfile,
  StoreType,
} from '@/lib/types';
import { DEFAULT_AGENT_CONFIG, DEFAULT_CONVERSATIONS } from '@/lib/default-config';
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

const INITIAL_CATALOG_PRODUCTS: CatalogProduct[] = [
  {
    id: 'p1',
    name: 'Pro Wireless Earbuds',
    price: '$45',
    description: 'Active noise cancellation with 30hr battery',
    category: 'Products',
    stock: 'In Stock',
  },
  {
    id: 'p2',
    name: 'Smart Fitness Watch',
    price: '$89',
    description: 'Heart rate monitor, waterproof GPS fitness band',
    category: 'Products',
    stock: 'In Stock',
  },
];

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

  // Conversations state
  const [conversations, setConversations] = useState<ConversationThread[]>(
    DEFAULT_CONVERSATIONS
  );
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>('thread-1');
  const firestoreThreadIdsRef = useRef<Set<string>>(new Set());

  // Captured orders state
  const [orders, setOrders] = useState<OrderRecord[]>([]);

  // Catalog products & source
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>(
    INITIAL_CATALOG_PRODUCTS
  );
  const [catalogSource, setCatalogSource] = useState<CatalogSourceConfig>({
    sheetUrl: '',
    autoSync: false,
  });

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
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        CATALOG_SOURCE_KEY,
        JSON.stringify(catalogSource)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [catalogSource, hydrated]);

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

    async function hydrateRouterMesh() {
      try {
        const res = await fetch('/api/ai-router', { cache: 'no-store' });
        const status = res.ok
          ? ((await res.json()) as { hasApiKey?: boolean })
          : null;
        if (!active || status?.hasApiKey) return;

        const snap = await getDoc(doc(db, 'secrets', 'aiRouter'));
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        if (!data.encryptedApiKey || !active) return;

        await fetch('/api/ai-router', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync',
            enabled: data.enabled,
            endpointUrl: data.endpointUrl,
            model: data.model,
            encryptedApiKey: data.encryptedApiKey,
            apiKeyMasked: data.apiKeyMasked,
            updatedAt: data.updatedAt,
          }),
        });
      } catch {
        // Ignore if not configured yet
      }
    }

    if (user) {
      void hydrateRouterMesh();
    }

    return () => {
      active = false;
    };
  }, [user]);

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

    const threadsQuery = query(collection(db, 'conversations'), limit(50));
    const unsubThreads = onSnapshot(
      threadsQuery,
      (snapshot) => {
        if (snapshot.empty) return;
        const liveIds = new Set<string>();
        const liveThreads: ConversationThread[] = snapshot.docs.map((d) => {
          liveIds.add(d.id);
          const raw = d.data() as Partial<ConversationThread>;
          return {
            id: d.id,
            customerName: raw.customerName || raw.phoneNumber || 'WhatsApp Customer',
            phoneNumber: raw.phoneNumber || `+${d.id}`,
            aiEnabled: raw.aiEnabled !== false,
            unreadCount: typeof raw.unreadCount === 'number' ? raw.unreadCount : 0,
            status: raw.status === 'resolved' ? 'resolved' : 'open',
            lastMessageAt: raw.lastMessageAt || 'Just now',
            messages: Array.isArray(raw.messages) ? raw.messages : [],
          };
        });
        firestoreThreadIdsRef.current = liveIds;
        setConversations((prev) => {
          const nonLive = prev.filter((t) => !liveIds.has(t.id));
          return [...liveThreads, ...nonLive];
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'conversations');
      }
    );

    return () => {
      unsubOrders();
      unsubThreads();
    };
  }, [userUid]);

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
              onSelectThread={(id) => {
                setSelectedThreadId(id);
                setConversations((prev) =>
                  prev.map((c) =>
                    c.id === id && c.unreadCount > 0 ? { ...c, unreadCount: 0 } : c
                  )
                );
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
                if (user && firestoreThreadIdsRef.current.has(id)) {
                  void updateDoc(doc(db, 'conversations', id), {
                    status: nextStatus,
                  }).catch((err) => {
                    console.warn('Could not update thread status:', err);
                  });
                }
              }}
              onSendHumanReply={(id, text) => {
                const timestamp = new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const newMsg = {
                  id: `m-${Date.now()}`,
                  role: 'human' as const,
                  text,
                  timestamp,
                };
                const existingThread = conversations.find((c) => c.id === id);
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
                      messages: nextMessages,
                    };
                  })
                );
                if (user && firestoreThreadIdsRef.current.has(id)) {
                  void updateDoc(doc(db, 'conversations', id), {
                    aiEnabled: false,
                    unreadCount: 0,
                    lastMessageAt: timestamp,
                    messages: nextMessages,
                  }).catch((err) => {
                    console.warn('Could not save human reply in Firestore:', err);
                  });
                }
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
              systemInstructions={agentConfig.systemInstructions}
              fallbackMessage={agentConfig.fallbackMessage}
              welcomeMessage={agentConfig.welcomeMessage}
              uiLang={uiLang}
              onChangeItems={(nextKb, toastMessage) => {
                handleSaveConfig(
                  { ...agentConfig, knowledgeBase: nextKb },
                  toastMessage
                );
              }}
              onSaveCatalogSource={async (nextSrc: CatalogSourceConfig) => {
                setCatalogSource(nextSrc);
              }}
              onReplaceCatalogProducts={async (
                nextProducts: CatalogProduct[],
                toastMsg?: string
              ) => {
                setCatalogProducts(nextProducts);
                showToast(toastMsg);
              }}
              onDeleteCatalogProduct={async (id: string) => {
                setCatalogProducts((prev) => prev.filter((p) => p.id !== id));
                showToast(
                  uiLang === 'bn' ? 'প্রোডাক্ট মুছে ফেলা হয়েছে।' : 'Product removed.'
                );
              }}
              onClearCatalog={async () => {
                setCatalogProducts([]);
                showToast(
                  uiLang === 'bn' ? 'ক্যাটালগ খালি করা হয়েছে।' : 'Catalog cleared.'
                );
              }}
              onSaveInstructions={(next) => {
                handleSaveConfig(
                  {
                    ...agentConfig,
                    systemInstructions: next.systemInstructions,
                    fallbackMessage: next.fallbackMessage,
                    welcomeMessage: next.welcomeMessage,
                  },
                  uiLang === 'bn'
                    ? 'AI ইনস্ট্রাকশন সেভ হয়েছে।'
                    : 'AI instructions saved.'
                );
              }}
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
