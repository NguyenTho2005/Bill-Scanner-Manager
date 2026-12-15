import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { eq } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import { getAppContainer } from '@/core/di/container';
import { expoSecureKeyValueStore } from '@/core/security/securityService';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, withHexAlpha } from '@/core/theme/tokens';
import { generateId } from '@/core/utils/id';
import { toVnd } from '@/core/utils/money';
import type {
  AssistantBlock,
  AssistantSettings,
  ChatMessage,
  TransactionDraft,
} from '@/features/assistant/domain/entities/assistant';

const SETTINGS_KEYS = {
  cloudEnabled: 'assistant.cloud_enabled',
  provider: 'assistant.provider',
  baseUrl: 'assistant.base_url',
  model: 'assistant.model',
  apiKey: 'bt.assistant.api_key', // SecureStore ONLY
} as const;

// Nạp và lưu cấu hình trợ lý AI (API key luôn được tách riêng vào SecureStore)
export async function loadAssistantSettings(): Promise<AssistantSettings> {
  const { db } = await getAppContainer();
  const rows: { key: string; value: string }[] = await db.select().from(schema.syncMetadata);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const provider = map.get(SETTINGS_KEYS.provider) === 'gemini' ? 'gemini' : 'openai';
  const apiKey = (await expoSecureKeyValueStore.getItem(SETTINGS_KEYS.apiKey)) ?? undefined;
  return {
    cloudEnabled: map.get(SETTINGS_KEYS.cloudEnabled) === 'true',
    provider,
    baseUrl:
      map.get(SETTINGS_KEYS.baseUrl) ||
      (provider === 'gemini'
        ? 'https://generativelanguage.googleapis.com/v1beta'
        : 'https://api.openai.com/v1'),
    model:
      map.get(SETTINGS_KEYS.model) ||
      (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'),
    apiKey,
  };
}

export async function saveAssistantSettings(settings: AssistantSettings): Promise<void> {
  const { db } = await getAppContainer();
  const pairs: [string, string][] = [
    [SETTINGS_KEYS.cloudEnabled, String(settings.cloudEnabled)],
    [SETTINGS_KEYS.provider, settings.provider],
    [SETTINGS_KEYS.baseUrl, settings.baseUrl.trim()],
    [SETTINGS_KEYS.model, settings.model.trim()],
  ];
  for (const [key, value] of pairs) {
    await db
      .insert(schema.syncMetadata)
      .values({ key, value })
      .onConflictDoUpdate({ target: schema.syncMetadata.key, set: { value } });
  }
  if (settings.apiKey?.trim()) {
    await expoSecureKeyValueStore.setItem(SETTINGS_KEYS.apiKey, settings.apiKey.trim());
  } else {
    await expoSecureKeyValueStore.deleteItem(SETTINGS_KEYS.apiKey);
  }
}

// Gọi trực tiếp LLM đám mây (BYO key) chỉ với số liệu tổng hợp khi NLU cục bộ không hiểu
async function queryCloudLlm(
  settings: AssistantSettings,
  snapshot: string,
  userMessage: string,
): Promise<string> {
  if (!settings.apiKey) throw new Error('Chưa nhập API key');
  const systemPrompt =
    'Bạn là trợ lý chi tiêu BillTracker. Trả lời ngắn gọn bằng tiếng Việt dựa trên số liệu tổng hợp sau (không bịa số):\n' +
    snapshot;

  if (settings.provider === 'gemini') {
    const endpoint = `${settings.baseUrl.replace(/\/+$/, '')}/models/${settings.model}:generateContent`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': settings.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nCâu hỏi: ${userMessage}` }] }],
      }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? 'Không có phản hồi.';
  }

  const endpoint = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      temperature: 0.3,
    }),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content ?? 'Không có phản hồi.';
}

const STARTER_PROMPTS = [
  'Tháng này tôi tiêu bao nhiêu?',
  'Top 5 khoản chi lớn nhất',
  'Chi tiêu theo danh mục',
  'Ngân sách còn lại',
  'Cà phê 45k',
];

// Popup chat trợ lý chi tiêu: ưu tiên xử lý offline trên thiết bị, tùy chọn fallback cloud LLM
export function AssistantPopup({
  visible,
  onClose,
  onTransactionCreated,
}: {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onTransactionCreated?: () => void;
}) {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<AssistantSettings>({
    cloudEnabled: false,
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  });

  React.useEffect(() => {
    if (!visible) return;
    void (async () => {
      const { db } = await getAppContainer();
      const rows = await db.select().from(schema.chatMessages);
      setMessages(
        rows.map((r) => ({
          id: r.id,
          role: r.role as 'user' | 'assistant',
          body: r.body,
          blocks: JSON.parse(r.blocksJson) as AssistantBlock[],
          suggestions: JSON.parse(r.suggestionsJson) as string[],
          isLocal: r.isLocal,
          isFeedback: r.isFeedback,
          createdAt: r.createdAt,
        })),
      );
      setSettings(await loadAssistantSettings());
    })();
  }, [visible]);

  // Xử lý sự kiện gửi câu hỏi: lưu tin nhắn, chạy NLU offline và fallback cloud nếu được bật
  const sendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || thinking) return;
    if (!textToSend) setInput('');

    const container = await getAppContainer();
    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      body: text,
      blocks: [],
      suggestions: [],
      isLocal: true,
      isFeedback: false,
      createdAt: new Date(),
    };
    setMessages((prev) => [...prev, userMsg]);
    await container.db.insert(schema.chatMessages).values({
      id: userMsg.id,
      role: 'user',
      body: userMsg.body,
      blocksJson: '[]',
      suggestionsJson: '[]',
      isLocal: true,
      isFeedback: false,
      createdAt: userMsg.createdAt,
    });

    setThinking(true);
    try {
      const query = await container.assistantEngine.understand(text);
      let reply = await container.assistantEngine.respondTo(query);

      if (query.intent === 'unknown' && settings.cloudEnabled && settings.apiKey) {
        try {
          const snapshot = await container.assistantEngine.buildAggregatedSnapshot();
          const cloudText = await queryCloudLlm(settings, snapshot, text);
          reply = {
            text: cloudText,
            blocks: [],
            suggestions: ['Tháng này tôi tiêu bao nhiêu?'],
            isLocal: false,
          };
        } catch (err) {
          reply = {
            text: reply.text,
            blocks: [
              {
                type: 'note',
                tone: 'warning',
                text: `Không kết nối được AI cloud (${err instanceof Error ? err.message : 'lỗi mạng'}). Đang dùng trả lời cục bộ.`,
              },
            ],
            suggestions: reply.suggestions,
            isLocal: true,
          };
        }
      }

      const botMsg: ChatMessage = {
        id: generateId(),
        role: 'assistant',
        body: reply.text,
        blocks: reply.blocks,
        suggestions: reply.suggestions,
        isLocal: reply.isLocal,
        isFeedback: query.intent === 'support',
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, botMsg]);
      await container.db.insert(schema.chatMessages).values({
        id: botMsg.id,
        role: 'assistant',
        body: botMsg.body,
        blocksJson: JSON.stringify(botMsg.blocks),
        suggestionsJson: JSON.stringify(botMsg.suggestions),
        isLocal: botMsg.isLocal,
        isFeedback: botMsg.isFeedback,
        createdAt: botMsg.createdAt,
      });
    } finally {
      setThinking(false);
    }
  };

  // Xác nhận lưu bản nháp giao dịch từ khung chat vào sổ chi tiêu SQLite
  const handleConfirmDraft = async (msgId: string, draft: TransactionDraft) => {
    const container = await getAppContainer();
    const now = new Date();
    await container.transactionRepo.createTransaction({
      id: generateId(),
      type: draft.type,
      amount: draft.amount,
      currency: 'VND',
      categoryId: draft.categoryId,
      merchant: draft.merchant ?? null,
      occurredAt: new Date(draft.occurredAt),
      note: draft.note ?? null,
      source: 'manual',
      status: 'confirmed',
      createdAt: now,
      updatedAt: now,
      revision: 0,
      syncState: 'pending',
      isShared: false,
    });

    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              blocks: m.blocks.map((b) =>
                b.type === 'draft'
                  ? { ...b, draft: { ...b.draft, status: 'created' } }
                  : b,
              ),
            },
      ),
    );
    const updatedBlocks = messages
      .find((m) => m.id === msgId)
      ?.blocks.map((b) =>
        b.type === 'draft' ? { ...b, draft: { ...b.draft, status: 'created' } } : b,
      );
    if (updatedBlocks) {
      await container.db
        .update(schema.chatMessages)
        .set({ blocksJson: JSON.stringify(updatedBlocks) })
        .where(eq(schema.chatMessages.id, msgId));
    }
    onTransactionCreated?.();
  };

  const clearHistory = async () => {
    const { db } = await getAppContainer();
    await db.delete(schema.chatMessages);
    setMessages([]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View
          style={[
            styles.popup,
            { backgroundColor: colors.background, borderColor: colors.line },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.line }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[styles.avatar, { backgroundColor: colors.ink }]}>
                <MaterialIcons name="auto-awesome" size={20} color={colors.background} />
              </View>
              <View>
                <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
                  Trợ lý chi tiêu
                </Text>
                <Text style={{ fontSize: 11, color: colors.muted }}>
                  {settings.cloudEnabled ? 'AI cloud đang bật (BYO key)' : 'Chạy hoàn toàn trên thiết bị'}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Pressable onPress={() => setShowSettings(true)} style={styles.iconBtn}>
                <MaterialIcons name="tune" size={20} color={colors.ink} />
              </Pressable>
              <Pressable onPress={() => void clearHistory()} style={styles.iconBtn}>
                <MaterialIcons name="delete-outline" size={20} color={colors.muted} />
              </Pressable>
              <Pressable onPress={onClose} style={styles.iconBtn}>
                <MaterialIcons name="close" size={22} color={colors.ink} />
              </Pressable>
            </View>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12 }}>
            {messages.length === 0 ? (
              <View style={{ gap: 10 }}>
                <View
                  style={[
                    styles.emptyHero,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
                  ]}
                >
                  <Text style={{ fontSize: 15, fontFamily: FontFamily.bold, color: colors.ink }}>
                    Hỏi chi tiêu hoặc ghi nhanh bằng tiếng Việt
                  </Text>
                  <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>
                    Xử lý offline từ SQLite. Nhập ví dụ như &ldquo;cà phê 45k&rdquo; để tạo nháp.
                  </Text>
                </View>
                {STARTER_PROMPTS.map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => void sendMessage(prompt)}
                    style={[
                      styles.promptTile,
                      { backgroundColor: colors.background, borderColor: colors.line },
                    ]}
                  >
                    <Text style={{ color: colors.ink, fontFamily: FontFamily.medium }}>
                      {prompt}
                    </Text>
                    <MaterialIcons name="north-east" size={16} color={colors.muted} />
                  </Pressable>
                ))}
              </View>
            ) : (
              messages.map((msg) => (
                <View
                  key={msg.id}
                  style={
                    msg.role === 'user'
                      ? [styles.userBubble, { backgroundColor: colors.ink }]
                      : [
                          styles.botBubble,
                          { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
                        ]
                  }
                >
                  <Text
                    style={{
                      color: msg.role === 'user' ? colors.background : colors.ink,
                      fontSize: 14,
                      lineHeight: 20,
                    }}
                  >
                    {msg.body}
                  </Text>
                  {msg.blocks.map((block, idx) => {
                    if (block.type === 'metrics') {
                      return (
                        <View
                          key={idx}
                          style={[
                            styles.blockCard,
                            { backgroundColor: colors.background, borderColor: colors.line },
                          ]}
                        >
                          {block.rows.map((r, rIdx) => (
                            <View key={rIdx} style={styles.metricRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={{ color: colors.muted, fontSize: 12 }}>{r.label}</Text>
                                {r.hint ? (
                                  <Text style={{ color: colors.muted, fontSize: 11 }}>{r.hint}</Text>
                                ) : null}
                              </View>
                              <Text
                                style={{
                                  color: colors.ink,
                                  fontFamily: FontFamily.bold,
                                  fontSize: 14,
                                }}
                              >
                                {r.value}
                              </Text>
                            </View>
                          ))}
                        </View>
                      );
                    }
                    if (block.type === 'transactions') {
                      return (
                        <View
                          key={idx}
                          style={[
                            styles.blockCard,
                            { backgroundColor: colors.background, borderColor: colors.line },
                          ]}
                        >
                          {block.items.map((it) => (
                            <View key={it.id} style={styles.metricRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                                  {it.title}
                                </Text>
                                <Text style={{ color: colors.muted, fontSize: 11 }}>
                                  {it.categoryName} · {it.dateLabel}
                                </Text>
                              </View>
                              <Text
                                style={{
                                  color: it.isExpense ? colors.error : colors.brandAccent,
                                  fontFamily: FontFamily.bold,
                                }}
                              >
                                {it.amountFormatted}
                              </Text>
                            </View>
                          ))}
                        </View>
                      );
                    }
                    if (block.type === 'note') {
                      return (
                        <View
                          key={idx}
                          style={[
                            styles.blockCard,
                            {
                              backgroundColor: withHexAlpha(colors.warning, 0.12),
                              borderColor: colors.warning,
                            },
                          ]}
                        >
                          <Text style={{ color: colors.ink, fontSize: 12 }}>{block.text}</Text>
                        </View>
                      );
                    }
                    if (block.type === 'draft') {
                      const d = block.draft;
                      return (
                        <View
                          key={idx}
                          style={[
                            styles.blockCard,
                            { backgroundColor: colors.background, borderColor: colors.brandAccent },
                          ]}
                        >
                          <Text style={{ color: colors.brandAccent, fontSize: 12, fontFamily: FontFamily.bold }}>
                            {d.type === 'income' ? 'Khoản thu nháp' : 'Khoản chi nháp'} · {d.categoryName}
                          </Text>
                          <Text style={{ color: colors.ink, fontSize: 20, fontFamily: FontFamily.bold, marginTop: 4 }}>
                            {toVnd(d.amount)}
                          </Text>
                          {d.note ? <Text style={{ color: colors.muted, fontSize: 13 }}>{d.note}</Text> : null}
                          {d.status === 'created' ? (
                            <Text style={{ color: colors.success, fontFamily: FontFamily.bold, marginTop: 8 }}>
                              Đã lưu vào sổ giao dịch
                            </Text>
                          ) : (
                            <Pressable
                              onPress={() => void handleConfirmDraft(msg.id, d)}
                              style={[styles.saveDraftBtn, { backgroundColor: colors.ink }]}
                            >
                              <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
                                Lưu giao dịch
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    }
                    return null;
                  })}
                </View>
              ))
            )}
            {thinking ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="small" color={colors.ink} />
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  Đang phân tích trên thiết bị...
                </Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={[styles.inputBar, { borderColor: colors.line, backgroundColor: colors.background }]}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder='Hỏi về chi tiêu hoặc "cà phê 45k"'
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink }]}
              onSubmitEditing={() => void sendMessage()}
            />
            <Pressable
              onPress={() => void sendMessage()}
              style={[styles.sendBtn, { backgroundColor: colors.ink }]}
            >
              <MaterialIcons name="arrow-upward" size={20} color={colors.background} />
            </Pressable>
          </View>
        </View>
      </View>

      {showSettings ? (
        <AssistantSettingsModal
          visible
          initialSettings={settings}
          onClose={() => setShowSettings(false)}
          onSaved={(next) => {
            setSettings(next);
            setShowSettings(false);
          }}
        />
      ) : null}
    </Modal>
  );
}

// Modal cấu hình nhà cung cấp LLM đám mây và API key cá nhân (BYO key)
export function AssistantSettingsModal({
  visible,
  initialSettings,
  onClose,
  onSaved,
}: {
  readonly visible: boolean;
  readonly initialSettings: AssistantSettings;
  readonly onClose: () => void;
  readonly onSaved: (settings: AssistantSettings) => void;
}) {
  const { colors } = useAppTheme();
  const [cloudEnabled, setCloudEnabled] = useState(initialSettings.cloudEnabled);
  const [provider, setProvider] = useState<'openai' | 'gemini'>(initialSettings.provider);
  const [baseUrl, setBaseUrl] = useState(initialSettings.baseUrl);
  const [model, setModel] = useState(initialSettings.model);
  const [apiKey, setApiKey] = useState(initialSettings.apiKey ?? '');

  const toggleCloud = (val: boolean) => {
    if (!val) {
      setCloudEnabled(false);
      return;
    }
    Alert.alert(
      'Bật AI Cloud (tùy chọn)',
      'Chỉ số liệu tổng hợp theo tháng/danh mục được gửi khi trợ lý offline không hiểu câu hỏi. Ảnh, hóa đơn gốc và API key không bao giờ gửi về máy chủ BillTracker.',
      [
        { text: 'Để sau', style: 'cancel' },
        { text: 'Tôi đồng ý', onPress: () => setCloudEnabled(true) },
      ],
    );
  };

  const handleSave = async () => {
    const next: AssistantSettings = {
      cloudEnabled,
      provider,
      baseUrl,
      model,
      apiKey: apiKey.trim() || undefined,
    };
    await saveAssistantSettings(next);
    onSaved(next);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.settingsSheet, { backgroundColor: colors.background }]}>
          <Text style={{ fontSize: 18, fontFamily: FontFamily.bold, color: colors.ink }}>
            Cấu hình trợ lý AI
          </Text>
          <View style={styles.switchRow}>
            <Text style={{ color: colors.ink, flex: 1 }}>Bật AI Cloud (BYO key)</Text>
            <Switch value={cloudEnabled} onValueChange={toggleCloud} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {(['openai', 'gemini'] as const).map((p) => (
              <Pressable
                key={p}
                onPress={() => {
                  setProvider(p);
                  setBaseUrl(
                    p === 'gemini'
                      ? 'https://generativelanguage.googleapis.com/v1beta'
                      : 'https://api.openai.com/v1',
                  );
                  setModel(p === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini');
                }}
                style={[
                  styles.providerChip,
                  {
                    borderColor: provider === p ? colors.ink : colors.line,
                    backgroundColor: provider === p ? colors.surfaceAlt : 'transparent',
                  },
                ]}
              >
                <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                  {p === 'openai' ? 'OpenAI-compatible' : 'Gemini'}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={baseUrl}
            onChangeText={setBaseUrl}
            placeholder="Base URL"
            placeholderTextColor={colors.muted}
            style={[styles.field, { color: colors.ink, borderColor: colors.line }]}
          />
          <TextInput
            value={model}
            onChangeText={setModel}
            placeholder="Model"
            placeholderTextColor={colors.muted}
            style={[styles.field, { color: colors.ink, borderColor: colors.line }]}
          />
          <TextInput
            value={apiKey}
            onChangeText={setApiKey}
            secureTextEntry
            placeholder="API Key (lưu trong SecureStore)"
            placeholderTextColor={colors.muted}
            style={[styles.field, { color: colors.ink, borderColor: colors.line }]}
          />
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
            <Pressable
              onPress={onClose}
              style={[styles.btnOutline, { borderColor: colors.line, flex: 1 }]}
            >
              <Text style={{ color: colors.ink }}>Đóng</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleSave()}
              style={[styles.btnFill, { backgroundColor: colors.ink, flex: 1 }]}
            >
              <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
                Lưu cấu hình
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.43)',
    justifyContent: 'flex-end',
    padding: 12,
  },
  popup: {
    height: '82%',
    borderRadius: AppRadius.popup,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: { padding: 6 },
  emptyHero: {
    padding: 16,
    borderRadius: AppRadius.sheet,
    borderWidth: 1,
  },
  promptTile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: AppRadius.card,
    borderWidth: 1,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomRightRadius: 5,
  },
  botBubble: {
    alignSelf: 'flex-start',
    maxWidth: '90%',
    padding: 14,
    borderRadius: 18,
    borderTopLeftRadius: 5,
    borderWidth: 1,
    gap: 10,
  },
  blockCard: {
    padding: 12,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    gap: 8,
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  saveDraftBtn: {
    marginTop: 8,
    paddingVertical: 10,
    borderRadius: AppRadius.control,
    alignItems: 'center',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: 10,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 4,
    borderRadius: AppRadius.xl,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 14, paddingVertical: 8 },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsSheet: {
    borderRadius: AppRadius.sheet,
    padding: 20,
    gap: 10,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 8 },
  providerChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: AppRadius.control,
    borderWidth: 1,
    alignItems: 'center',
  },
  field: {
    borderWidth: 1,
    borderRadius: AppRadius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  btnOutline: {
    borderWidth: 1,
    borderRadius: AppRadius.control,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnFill: {
    borderRadius: AppRadius.control,
    paddingVertical: 12,
    alignItems: 'center',
  },
});
