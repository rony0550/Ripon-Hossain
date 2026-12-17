import { AgentConfig, ConversationThread, KnowledgeItem } from './types';
import { DEFAULT_AUTOMATION_CONFIG } from './automation';

export interface AgentPreset {
  id: string;
  label: string;
  description: string;
  config: Partial<AgentConfig>;
  knowledgeBase: KnowledgeItem[];
}

export const DEFAULT_KNOWLEDGE_BASE: KnowledgeItem[] = [
  {
    id: 'kb-1',
    title: 'Delivery times & shipping fees',
    category: 'Policies',
    content:
      'Inside Dhaka delivery takes 24 to 48 hours and costs ৳70. Outside Dhaka delivery takes 2 to 4 business days and costs ৳130. Free shipping is available on orders above ৳2,500.',
    enabled: true,
    updatedAt: '2026-12-10',
  },
  {
    id: 'kb-2',
    title: 'Order placement process',
    category: 'FAQ',
    content:
      'To place an order via WhatsApp, ask the customer for: (1) Product name and size/variant, (2) Full name, (3) Delivery address, and (4) Active phone number. Payment is Cash on Delivery or bKash/Nagad advance.',
    enabled: true,
    updatedAt: '2026-12-11',
  },
  {
    id: 'kb-3',
    title: 'Classic Cotton Polo',
    category: 'Products',
    price: '৳950',
    content:
      'Classic Cotton Polo (৳950). Breathable everyday cotton pique shirt. Available sizes: M, L, XL, XXL. Includes a 7-day easy exchange guarantee.',
    enabled: true,
    updatedAt: '2026-12-12',
  },
  {
    id: 'kb-6',
    title: 'Minimal Leather Wallet',
    category: 'Products',
    price: '৳1,250',
    imageUrl: '/images/leather-wallet.jpg',
    content:
      'Minimal Leather Wallet (৳1,250). Full-grain slim bifold wallet available in Tan Brown and Black. Includes a 7-day easy exchange guarantee.',
    enabled: true,
    updatedAt: '2026-12-15',
  },
  {
    id: 'kb-7',
    title: 'Everyday Canvas Backpack',
    category: 'Products',
    price: '৳2,100',
    imageUrl: '/images/canvas-backpack.jpg',
    content:
      'Everyday Canvas Backpack (৳2,100). Waxed canvas backpack with leather straps available in Olive Green and Charcoal. Fits up to a 15-inch laptop.',
    enabled: true,
    updatedAt: '2026-12-15',
  },
  {
    id: 'kb-4',
    title: 'Return & exchange policy',
    category: 'Policies',
    content:
      'Unused items in original packaging can be exchanged within 7 days of delivery. Defective or wrong items are replaced free of charge within 48 hours after photo verification.',
    enabled: true,
    updatedAt: '2026-12-14',
  },
  {
    id: 'kb-5',
    title: 'Business hours & human escalation',
    category: 'Hours & Contact',
    content:
      'AI support runs 24/7. Human specialists are available Saturday to Thursday from 10:00 AM to 8:00 PM (BST). Email: support@northline-example.com.',
    enabled: true,
    updatedAt: '2026-12-15',
  },
];

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  brandName: 'WaFlow',
  agentName: 'Nadia',
  businessName: 'Northline Goods',
  supportEmail: 'support@northline-example.com',
  whatsappDisplayNumber: '+880 1700-000000',
  tone: 'friendly',
  replyLanguage: 'auto',
  welcomeMessage:
    'Hi! Welcome to Northline Goods. I can help you check product prices, delivery times, or place an order right here on WhatsApp.',
  fallbackMessage:
    "I don't have that exact detail right now, so I've noted it for a team member. You can also reach us directly at support@northline-example.com.",
  systemInstructions:
    'Act as a helpful WhatsApp customer support and order assistant. Keep replies concise, scannable, and mobile-friendly (2–4 short sentences max unless listing products). Always match the customer language (English, Bengali, or Banglish). Never invent prices, discounts, or delivery promises not present in the knowledge base. When a customer wants to buy, politely collect product, quantity, name, phone number, and delivery address.',
  businessHours: 'Sat–Thu, 10:00 AM – 8:00 PM BST (AI active 24/7)',
  autoReplyEnabled: true,
  quickPrompts: [
    'What are your delivery charges and times?',
    'Show me your featured products and prices',
    'আপনার রিটার্ন পলিসি কী?',
    'I want to order a Leather Wallet',
  ],
  knowledgeBase: DEFAULT_KNOWLEDGE_BASE,
  automation: DEFAULT_AUTOMATION_CONFIG,
};

export const AGENT_PRESETS: AgentPreset[] = [
  {
    id: 'ecommerce',
    label: 'Online Store',
    description: 'Orders, delivery fees, exchanges, and product catalog Q&A.',
    config: {
      agentName: 'Nadia',
      businessName: 'Northline Goods',
      tone: 'friendly',
      welcomeMessage:
        'Hi! Welcome to Northline Goods. I can help you check product prices, delivery times, or place an order right here on WhatsApp.',
      quickPrompts: [
        'What are your delivery charges and times?',
        'Show me your featured products and prices',
        'আপনার রিটার্ন পলিসি কী?',
        'I want to order a Leather Wallet',
      ],
    },
    knowledgeBase: DEFAULT_KNOWLEDGE_BASE,
  },
  {
    id: 'agency',
    label: 'Digital Agency',
    description: 'Service packages, pricing tiers, timelines, and call booking.',
    config: {
      agentName: 'Rafi',
      businessName: 'Harbor Digital Studio',
      tone: 'professional',
      welcomeMessage:
        'Hello! Thanks for reaching out to Harbor Digital Studio. Ask about our website packages, WhatsApp automation setup, or book a discovery call.',
      systemInstructions:
        'Qualify incoming agency leads politely. Answer package pricing and timeline questions clearly from the knowledge base. When a prospect shows interest, ask for their business type, goal, and preferred time for a 15-minute discovery call.',
      quickPrompts: [
        'What packages do you offer?',
        'How long does a WhatsApp bot setup take?',
        'Can I book a discovery call?',
        'ওয়েবসাইট বানানোর খরচ কত?',
      ],
    },
    knowledgeBase: [
      {
        id: 'ag-1',
        title: 'Starter Website Package',
        category: 'Pricing',
        content:
          'Landing page + mobile responsive design + WhatsApp chat button + basic SEO. Delivery in 5–7 business days. Price: $290 one-time.',
        enabled: true,
        updatedAt: '2026-12-15',
      },
      {
        id: 'ag-2',
        title: 'WhatsApp AI Agent Setup',
        category: 'Products',
        content:
          'Full Meta Cloud API connection, custom knowledge base training, web admin dashboard, and deployment. Delivery in 3–5 business days. Price: $350 one-time setup.',
        enabled: true,
        updatedAt: '2026-12-15',
      },
      {
        id: 'ag-3',
        title: 'Discovery calls & revisions',
        category: 'FAQ',
        content:
          'Discovery calls are free for 15 minutes over Google Meet. Every project includes two rounds of design and copy revisions.',
        enabled: true,
        updatedAt: '2026-12-15',
      },
    ],
  },
  {
    id: 'clinic',
    label: 'Medical Clinic',
    description: 'Doctor schedules, appointment booking, fees, and clinic location.',
    config: {
      agentName: 'Sadia',
      businessName: 'Greenfield Care Clinic',
      tone: 'concise',
      welcomeMessage:
        'Welcome to Greenfield Care Clinic. I can share doctor timings, consultation fees, or help you request an appointment.',
      systemInstructions:
        'Be calm, clear, and empathetic. Never diagnose medical conditions or prescribe medicine—advise urgent cases to visit emergency care or call the front desk. Collect patient name, preferred doctor/department, and desired day/time for appointments.',
      quickPrompts: [
        'What are your clinic hours?',
        'How much is a general consultation?',
        'I want to book an appointment for tomorrow',
        'ডাক্তারের সিরিয়াল কীভাবে নেবো?',
      ],
    },
    knowledgeBase: [
      {
        id: 'cl-1',
        title: 'Consultation fees',
        category: 'Pricing',
        content:
          'General Physician: ৳600. Pediatrics: ৳800. Dermatology: ৳1,000. Follow-up within 14 days is 50% off.',
        enabled: true,
        updatedAt: '2026-12-15',
      },
      {
        id: 'cl-2',
        title: 'Clinic location & timings',
        category: 'Hours & Contact',
        content:
          'House 14, Road 7, Dhanmondi, Dhaka. Open Saturday to Thursday, 9:00 AM to 9:00 PM. Friday: 4:00 PM to 9:00 PM.',
        enabled: true,
        updatedAt: '2026-12-15',
      },
    ],
  },
];

export const DEFAULT_CONVERSATIONS: ConversationThread[] = [
  {
    id: 'conv-1',
    customerName: 'Tanvir Ahmed',
    phoneNumber: '+880 1712-449012',
    aiEnabled: true,
    unreadCount: 0,
    status: 'open',
    lastMessageAt: '10:42 AM',
    messages: [
      {
        id: 'm-1',
        role: 'user',
        text: 'Assalamu alaikum, delivery charge koto Dhaka er baire?',
        timestamp: '10:41 AM',
      },
      {
        id: 'm-2',
        role: 'assistant',
        text: 'Walaikum assalam! Outside Dhaka delivery costs ৳130 and usually takes 2–4 business days. Orders above ৳2,500 qualify for free shipping.',
        timestamp: '10:41 AM',
        latencyMs: 640,
      },
      {
        id: 'm-3',
        role: 'user',
        text: 'Canvas backpack ta ki Olive color e available?',
        timestamp: '10:42 AM',
      },
      {
        id: 'm-4',
        role: 'assistant',
        text: 'Yes! The Everyday Canvas Backpack is available in Olive and Charcoal at ৳2,100. Would you like to place an order?',
        timestamp: '10:42 AM',
        latencyMs: 590,
      },
    ],
  },
  {
    id: 'conv-2',
    customerName: 'Farhana Islam',
    phoneNumber: '+880 1819-773205',
    aiEnabled: false,
    unreadCount: 1,
    status: 'open',
    lastMessageAt: '09:15 AM',
    messages: [
      {
        id: 'm-5',
        role: 'user',
        text: 'I received a Medium polo instead of Large. Can I exchange it?',
        timestamp: '09:14 AM',
      },
      {
        id: 'm-6',
        role: 'assistant',
        text: 'Sorry about that! Wrong items are exchanged free of charge within 48 hours after photo verification. Could you share a quick photo of the item tag?',
        timestamp: '09:14 AM',
        latencyMs: 710,
      },
      {
        id: 'm-7',
        role: 'user',
        text: 'Sure, sending the photo now. Can a human agent confirm pickup?',
        timestamp: '09:15 AM',
      },
    ],
  },
  {
    id: 'conv-3',
    customerName: 'Mahmudul Hasan',
    phoneNumber: '+880 1911-308944',
    aiEnabled: true,
    unreadCount: 0,
    status: 'resolved',
    lastMessageAt: 'Yesterday',
    messages: [
      {
        id: 'm-8',
        role: 'user',
        text: 'Do you support Cash on Delivery?',
        timestamp: 'Yesterday',
      },
      {
        id: 'm-9',
        role: 'assistant',
        text: 'Yes, we support Cash on Delivery nationwide as well as bKash and Nagad payments.',
        timestamp: 'Yesterday',
        latencyMs: 520,
      },
    ],
  },
  {
    id: 'conv-4',
    customerName: 'Nusrat Jahan',
    phoneNumber: '+880 1675-882104',
    aiEnabled: true,
    unreadCount: 0,
    status: 'resolved',
    lastMessageAt: 'Dec 14',
    messages: [
      {
        id: 'm-10',
        role: 'user',
        text: 'What are your support hours?',
        timestamp: 'Dec 14',
      },
      {
        id: 'm-11',
        role: 'assistant',
        text: 'Our AI assistant is available 24/7, and our human team replies Saturday to Thursday from 10:00 AM to 8:00 PM (BST).',
        timestamp: 'Dec 14',
        latencyMs: 495,
      },
    ],
  },
];
