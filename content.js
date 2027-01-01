(() => {
if (window.__AI_TELEGRAM_BRIDGE_CONTENT_LOADED__) {
 return;
}
window.__AI_TELEGRAM_BRIDGE_CONTENT_LOADED__ = true;

// content.js v5.0
// Claude, ChatGPT, Gemini, Telegram 범용 지원
const CTB_RUNTIME_BUILD = '090-27';
const ctbTelegramRefreshDocumentId =
  Math.random().toString(36).slice(2) +
  Date.now().toString(36);

console.log(
  '[CTB] content runtime ' +
  CTB_RUNTIME_BUILD
);

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── 현재 사이트 감지 ──
const SITE = (() => {
  const h = location.hostname;
  if (h === 'claude.ai') return 'claude';
  if (h === 'chat.openai.com' || h === 'chatgpt.com') return 'chatgpt';
  if (h === 'gemini.google.com') return 'gemini';
  if (h.includes('web.telegram.org')) return 'telegram';
  return null;
})();

const SITE_NAME = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini', telegram: 'Telegram' }[SITE] || 'AI';

const CTB_DIAG_KEY = 'ctb_diag_v1';

const CTB_DIAG_CODES = {
  draftSource:['visible','dom_only','editor_ui','format_only'],
  draft:[
    'detected','cleared','persistent',
    'input_changed','prepaste_blocked'
  ],
  chain: [
    'A','B','C','D','E','F','G','H',
    'I','J','K','L','M','N',
    'anchor_wait','restore','other'
  ],
  watcher: ['stopped','scan_exception'],
  dispatch: [
    'ok','failed','runtime_error','stale_callback'
  ],
  restore: [
    'ok','gpt_recovery_route_invalid',
    'gpt_watcher_conflict','gpt_transfer_busy',
    'anchor_primary','anchor_alias','anchor_digest',
    'anchor_missing','anchor_multiple','anchor_changed',
    'anchor_not_latest','anchor_exception',
    'gpt_recovery_anchor_unconfirmed','other'
  ],
  probe: [
    'idle','waiting_job','waiting_report',
    'ready_detected','ambiguous','cancelled',
    'timeout','other'
  ],
  job: [
    'unmatched','multiple','ignored',
    'confirmed','failed',
    'duplicate_job','stage_mismatch',
    'missing_stage','legacy_stage_unknown',
    'same_stage_pending','route_inactive',
    'send_proof_pending'
  ],
  delivery: ['ok','failed','runtime_error'],
  refresh: ['commit'],
  recovery: ['report_restored','proof_pending'],
  confirmation: [
    'ok',
    'conversation_changed',
    'new_post_unconfirmed',
    'body_mismatch',
    'composer_unconfirmed',
    'exception'
  ]
};

let ctbDiagScan = {};
let ctbDiagConfirmation = null;

function ctbDiagRead() {
  try {
    const raw = JSON.parse(
      sessionStorage.getItem(CTB_DIAG_KEY) || '[]'
    );

    if (!Array.isArray(raw)) return [];

    return raw.filter(item =>
      Number.isFinite(item?.at) &&
      Object.hasOwn(CTB_DIAG_CODES,item.kind) &&
      CTB_DIAG_CODES[item.kind].includes(item.code)
    ).slice(-80).map(item => ({
      at:item.at,
      kind:item.kind,
      code:item.code
    }));
  } catch {
    return [];
  }
}

function ctbDiagEvent(kind, code) {
  try {
    if (!Object.hasOwn(CTB_DIAG_CODES,kind)) return;

    if (!CTB_DIAG_CODES[kind].includes(code)) {
      code = 'other';
    }

    if (!CTB_DIAG_CODES[kind].includes(code)) return;

    const events = ctbDiagRead();
    const last = events[events.length-1];

    if (
      last?.kind === kind &&
      last?.code === code &&
      Date.now() - last.at < 10000
    ) return;

    events.push({
      at:Date.now(),
      kind,
      code
    });

    sessionStorage.setItem(
      CTB_DIAG_KEY,
      JSON.stringify(events.slice(-80))
    );
  } catch {}
}


// ── 복사 모드: 'full' | 'code' (AI→TG)
let copyMode = 'code'; // 기본값: 코드블록
// ── TG→AI 모드: 'all' | 'last'
let tgCopyMode = 'all'; // 기본값: 답변전체

// ── 공통 입력 함수 ──
function normalizeBridgeText(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function getContentEditablePlainText(el) {
  return normalizeBridgeText(el.innerText || el.textContent || '');
}

function setContentEditableTextWithBreaks(el, text) {
  const normalizedText = normalizeBridgeText(text);

  el.textContent = '';

  const lines = normalizedText.split('\n');
  lines.forEach(function(line, index) {
    if (index > 0) {
      el.appendChild(document.createElement('br'));
    }
    if (line) {
      el.appendChild(document.createTextNode(line));
    }
  });

  el.dispatchEvent(new InputEvent('input', {
    bubbles: true,
    cancelable: true,
    data: normalizedText,
    inputType: 'insertText'
  }));
}

function dispatchPasteText(el, text, trace) {
  const normalizedText = normalizeBridgeText(text);

  try {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData('text/plain', normalizedText);

    const pasteEvent = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: dataTransfer
    });

    el.dispatchEvent(pasteEvent);
    trace?.paste(pasteEvent);
    return true;
  } catch (e) {
    return false;
  }
}

function setInput(el, text) {
  const normalizedText = normalizeBridgeText(text);

  el.focus();

  if (el.isContentEditable) {
    document.execCommand('selectAll', false, null);

    const pasteDispatched = dispatchPasteText(el, normalizedText);

    setTimeout(function() {
      const currentText = getContentEditablePlainText(el).trim();
      const expectedText = normalizedText.trim();

      if (!currentText || currentText !== expectedText) {
        document.execCommand('selectAll', false, null);
        const inserted = document.execCommand('insertText', false, normalizedText);

        const afterInsertText = getContentEditablePlainText(el).trim();

        if (!inserted || !afterInsertText || afterInsertText !== expectedText) {
          document.execCommand('selectAll', false, null);
          setContentEditableTextWithBreaks(el, normalizedText);
        }
      }
    }, pasteDispatched ? 80 : 0);

    return;
  }

  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
  if (nativeSetter) nativeSetter.call(el, normalizedText);
  else el.value = normalizedText;

  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// ── 토큰 추정 ──
function estimateTokens(text) {
  if (!text) return 0;
  const korean = (text.match(/[가-힣]/g) || []).length;
  const others = text.length - korean;
  return Math.ceil(korean / 2 + others / 4);
}

// ────────────────────────────────────────
// Claude
// ────────────────────────────────────────
function claude_getResponse() {
  const selectors = ['.font-claude-message', '[data-testid="assistant-message"]', '.prose', '.standard-markdown'];
  for (const sel of selectors) {
    const els = document.querySelectorAll(sel);
    if (!els.length) continue;
    const last = els[els.length - 1];
    const code = last.querySelectorAll('pre');
    if (copyMode === 'code' && code.length) return code[code.length - 1].innerText?.trim() || null;
    return last.innerText?.trim() || null;
  }
  return null;
}

function claude_isStreaming() {
  const stops = [
    'button[aria-label="Stop generating"]', 'button[aria-label="Stop response"]',
    'button[aria-label="응답 중지"]', 'button[data-testid="stop-button"]', 'button[aria-label="Stop"]'
  ];
  return stops.some(s => document.querySelector(s));
}

async function claude_pasteInput(text, autoSend) {
  const input = document.querySelector('[data-testid="chat-input"]');
  if (!input) return { ok: false, error: '입력창을 찾을 수 없어요.' };
  setInput(input, text);
  if (!autoSend) return { ok: true };
  await sleep(400);
  const btn = document.querySelector('button[aria-label="메시지 보내기"], button[aria-label="Send message"]');
  if (!btn || btn.disabled) return { ok: false, error: '전송 버튼을 찾을 수 없어요.' };
  btn.click();
  return { ok: true };
}

function claude_getInputEl() {
  return document.querySelector('[data-testid="chat-input"]');
}

// ────────────────────────────────────────
// ChatGPT
// ────────────────────────────────────────
const CHATGPT_ROLLOUT_ASSISTANT_SELECTOR =
  '[data-chatgpt-search-unit-key$=":assistant"]' +
  '[data-chatgpt-search-message-ids]';

const CHATGPT_ROLLOUT_ASSISTANT_MARKER_SELECTOR =
  '[data-conversation-role="assistant"], ' +
  '[data-chatgpt-agent-turn-start]';

function chatgpt_readCodeNodeText(node) {
  if (!node) {
    return '';
  }

  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue || '';
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  if (node.tagName === 'BR') {
    return '\n';
  }

  if (
    node.matches?.(
      '[data-markdown-copy="exclude"]'
    )
  ) {
    return '';
  }

  return Array.from(node.childNodes)
    .map(chatgpt_readCodeNodeText)
    .join('');
}

function chatgpt_extractRolloutCode(widget) {
  if (!widget) {
    return '';
  }

  const editor =
    widget.querySelector(
      '[role="textbox"][aria-label="Edit code"]'
    ) ||
    widget.querySelector(
      '[role="textbox"][data-language]'
    ) ||
    widget.querySelector(
      '[contenteditable="true"][data-language]'
    );

  if (editor) {
    const lines =
      Array.from(
        editor.querySelectorAll('.cm-line')
      );

    if (lines.length) {
      return lines
        .map(function(line) {
          return line.textContent || '';
        })
        .join('\n')
        .replace(/\u00a0/g, ' ')
        .replace(/\u200b/g, '')
        .replace(/\r\n?/g, '\n')
        .replace(/\n+$/g, '');
    }

    const editorText =
      editor.textContent || '';

    if (editorText.trim()) {
      return editorText
        .replace(/\u00a0/g, ' ')
        .replace(/\u200b/g, '')
        .replace(/\r\n?/g, '\n')
        .replace(/\n+$/g, '');
    }
  }

  const code =
    Array.from(
      widget.querySelectorAll(
        'pre code, code'
      )
    ).find(function(node) {
      return !node.closest?.(
        '[data-markdown-copy="exclude"]'
      );
    });

  if (code) {
    return chatgpt_readCodeNodeText(code)
      .replace(/\u00a0/g, ' ')
      .replace(/\u200b/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/\n+$/g, '');
  }

  return '';
}

function chatgpt_extractCodeText(root) {
  if (!root) {
    return '';
  }

  if (
    root.matches?.(
      '[data-markdown-copy="code-block"]'
    )
  ) {
    const rolloutText =
      chatgpt_extractRolloutCode(root);

    if (rolloutText.trim()) {
      return rolloutText;
    }
  }

  const source =
    root.querySelector?.(
      'pre.cm-content code, ' +
      '.cm-content code, ' +
      'pre code, ' +
      'code'
    ) ||
    (
      root.matches?.('.cm-content')
        ? root
        : root.querySelector?.(
            '.cm-content'
          )
    ) ||
    root;

  return chatgpt_readCodeNodeText(source)
    .replace(/\u00a0/g, ' ')
    .replace(/\u200b/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n+$/g, '');
}

function chatgpt_getLatestAssistantContext() {
  /*
   * 최신 ChatGPT DOM 우선:
   * section[data-turn="assistant"]
   *
   * 구버전 fallback:
   * [data-message-author-role="assistant"]
   */
  const rolloutAssistants =
    Array.from(
      document.querySelectorAll(
        CHATGPT_ROLLOUT_ASSISTANT_SELECTOR
      )
    ).filter(function(node) {
      return node && node.isConnected;
    });

  if (rolloutAssistants.length) {
    const message =
      rolloutAssistants[
        rolloutAssistants.length - 1
      ];

    const turn =
      message.closest('[data-turn-key]') ||
      message.closest(
        '[data-testid^="conversation-turn-"]'
      ) ||
      message.closest('article') ||
      message;

    const assistant =
      message.querySelector(
        '[data-markdown-text-style="assistant-message"]'
      ) ||
      message.querySelector('.markdown') ||
      message;

    return {
      assistant: assistant,
      message: message,
      turn: turn,
      renderer: 'rollout'
    };
  }

  const rolloutTurns =
    Array.from(
      document.querySelectorAll(
        '[data-turn-key]'
      )
    ).filter(function(turn) {
      return (
        turn.isConnected &&
        turn.querySelector(
          CHATGPT_ROLLOUT_ASSISTANT_MARKER_SELECTOR
        )
      );
    });

  if (rolloutTurns.length) {
    const turn =
      rolloutTurns[
        rolloutTurns.length - 1
      ];

    const message =
      turn.querySelector(
        CHATGPT_ROLLOUT_ASSISTANT_SELECTOR
      );

    const assistant =
      message?.querySelector(
        '[data-markdown-text-style="assistant-message"]'
      ) ||
      turn.querySelector(
        '[data-markdown-text-style="assistant-message"]'
      ) ||
      message ||
      turn;

    return {
      assistant: assistant,
      message: message || assistant,
      turn: turn,
      renderer: 'rollout'
    };
  }

  const turnSelectors = [
    'main section[data-turn="assistant"]',
    'section[data-turn="assistant"]'
  ];

  let turns = [];

  for (const selector of turnSelectors) {
    turns = Array.from(
      document.querySelectorAll(selector)
    ).filter(function(node) {
      return node && node.isConnected;
    });

    if (turns.length) {
      break;
    }
  }

  if (turns.length) {
    const turn =
      turns[turns.length - 1];

    const assistant =
      turn.querySelector(
        '[data-message-author-role="assistant"]'
      ) ||
      turn.querySelector('.markdown') ||
      turn.querySelector('[class*="markdown"]') ||
      turn;

    return {
      assistant: assistant,
      turn: turn
    };
  }

  const legacy =
    Array.from(
      document.querySelectorAll(
        '[data-message-author-role="assistant"]'
      )
    ).filter(function(node) {
      return node && node.isConnected;
    });

  if (!legacy.length) {
    return null;
  }

  const assistant =
    legacy[legacy.length - 1];

  const turn =
    assistant.closest(
      'section[data-turn="assistant"]'
    ) ||
    assistant.closest(
      '[data-testid^="conversation-turn-"]'
    ) ||
    assistant.closest('article') ||
    assistant;

  return {
    assistant: assistant,
    turn: turn
  };
}

function chatgpt_getCodeBlockCandidates(
  assistant,
  turn
) {
  const roots = [];

  if (turn) {
    roots.push(turn);
  }

  if (
    assistant &&
    assistant !== turn
  ) {
    roots.push(assistant);
  }

  const selectors = [
    '[data-markdown-copy="code-block"]',
    '[id="code-block-viewer"]',
    '[id="code-block-viewer"] .cm-content',
    'pre.cm-content',
    '.markdown pre',
    '.cm-content',
    'pre'
  ];

  const seen =
    new Set();

  const candidates =
    [];

  roots.forEach(function(root) {
    if (!root || !root.querySelectorAll) {
      return;
    }

    selectors.forEach(function(selector) {
      Array.from(
        root.querySelectorAll(selector)
      ).forEach(function(node) {
        if (
          !node ||
          !node.isConnected ||
          seen.has(node)
        ) {
          return;
        }

        const owningRolloutWidget =
          node.closest?.(
            '[data-markdown-copy="code-block"]'
          );

        if (
          owningRolloutWidget &&
          owningRolloutWidget !== node &&
          seen.has(owningRolloutWidget)
        ) {
          return;
        }

        /*
         * code-block-viewer 내부의 pre와
         * 동일한 실제 코드블록이 중복 수집될 수 있으므로
         * 실제 target을 정규화한다.
         */
        const target =
          node.matches(
            '[id="code-block-viewer"]'
          )
            ? (
                node.querySelector(
                  'pre.cm-content'
                ) ||
                node.querySelector(
                  '.cm-content'
                ) ||
                node.querySelector(
                  'pre'
                ) ||
                node
              )
            : node;

        if (
          !target ||
          seen.has(target)
        ) {
          return;
        }

        seen.add(node);
        seen.add(target);
        candidates.push(target);
      });
    });
  });

  if (!candidates.length && assistant) {
    Array.from(
      assistant.querySelectorAll('code')
    ).forEach(function(node) {
      if (
        node &&
        node.isConnected &&
        chatgpt_isVisible(node) &&
        (node.textContent || '').trim() &&
        !seen.has(node)
      ) {
        seen.add(node);
        candidates.push(node);
      }
    });
  }

  /*
   * DOM 순서대로 정렬.
   * 마지막 코드블록을 정확히 선택하기 위함.
   */
  candidates.sort(function(a, b) {
    if (a === b) {
      return 0;
    }

    const position =
      a.compareDocumentPosition(b);

    if (
      position &
      Node.DOCUMENT_POSITION_FOLLOWING
    ) {
      return -1;
    }

    if (
      position &
      Node.DOCUMENT_POSITION_PRECEDING
    ) {
      return 1;
    }

    return 0;
  });

  return candidates;
}

const CTB_CHAIN_APPROVAL_LINE = '실행해';

function ctbChainNormalizeText(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u200b/g, '')
    .replace(/\n+$/g, '');
}

function ctbChainIsRunInstruction(value) {
  const text = ctbChainNormalizeText(value);

  if (!text.trim()) return false;

  const lines = text.split('\n');

  if (lines[0].trim() !== '/run') {
    return false;
  }

  if (
    lines[lines.length - 1].trim() !==
    CTB_CHAIN_APPROVAL_LINE
  ) {
    return false;
  }

  return (
    lines.filter(function(line) {
      return line.trim() === CTB_CHAIN_APPROVAL_LINE;
    }).length === 1
  );
}

function ctbChainSelectInstruction(texts) {
  const valid = texts.filter(
    ctbChainIsRunInstruction
  );

  return {
    count:valid.length,
    text:valid.length === 1
      ? valid[0] : null
  };
}

function ctbChainGetInstruction(context) {
  ctbDiagScan = {
    at:Date.now(),
    context:!!(context?.assistant && context?.turn),
    blocks:0,
    run:false,
    approval:false,
    valid:false,
    root:false
  };

  if (!context?.assistant || !context?.turn) {
    return null;
  }

  const candidates = chatgpt_getCodeBlockCandidates(
    context.assistant,
    context.turn
  );

  const blocks = new Map();

  for (const node of candidates) {
    if (node.closest(
      '[hidden],[aria-hidden="true"],[inert]'
    )) continue;

    const root =
      node.closest?.(
        '[data-markdown-copy="code-block"]'
      ) ||
      node.closest?.(
        '[id="code-block-viewer"]'
      ) ||
      node.closest?.('pre') ||
      node;

    if (blocks.has(root)) {
      continue;
    }

    const text = ctbChainNormalizeText(
      chatgpt_extractCodeText(node)
    );

    if (!text.trim()) {
      continue;
    }

    blocks.set(root, text);
  }

  ctbDiagScan.blocks = blocks.size;

  const texts = Array.from(blocks.values());
  const selected = ctbChainSelectInstruction(texts);

  ctbDiagScan.runBlocks = texts.filter(
    text => text.split('\n')[0]?.trim() === '/run'
  ).length;

  ctbDiagScan.validBlocks = selected.count;
  ctbDiagScan.run = ctbDiagScan.runBlocks > 0;

  ctbDiagScan.approval = texts.some(
    text => text.split('\n').at(-1)?.trim() ===
      CTB_CHAIN_APPROVAL_LINE
  );

  ctbDiagScan.valid = !!selected.text;

  ctbDiagScan.selection =
    selected.count === 1
      ? 'unique'
      : selected.count > 1
        ? 'multiple'
        : 'none';

  return selected.text;
}

function chatgpt_collectResponseDiagnostics() {
  const rolloutAssistants =
    document.querySelectorAll(
      CHATGPT_ROLLOUT_ASSISTANT_SELECTOR
    ).length;

  const turnKeys =
    document.querySelectorAll(
      '[data-turn-key]'
    ).length;

  const assistantMarkdown =
    document.querySelectorAll(
      '[data-markdown-text-style="assistant-message"]'
    ).length;

  const codeWidgets =
    document.querySelectorAll(
      '[data-markdown-copy="code-block"]'
    ).length;

  const codeEditors =
    document.querySelectorAll(
      '[role="textbox"][aria-label="Edit code"]'
    ).length;

  const cmLines =
    document.querySelectorAll(
      '.cm-line'
    ).length;

  const assistantSections =
    document.querySelectorAll(
      'section[data-turn="assistant"]'
    ).length;

  const legacyAssistants =
    document.querySelectorAll(
      '[data-message-author-role="assistant"]'
    ).length;

  const codeViewers =
    document.querySelectorAll(
      '[id="code-block-viewer"]'
    ).length;

  const cmContents =
    document.querySelectorAll(
      '.cm-content'
    ).length;

  const preBlocks =
    document.querySelectorAll(
      'pre'
    ).length;

  const codeNodes =
    document.querySelectorAll(
      'code'
    ).length;

  const latestContext =
    chatgpt_getLatestAssistantContext?.();

  const turnCodeViewers =
    latestContext?.turn
      ? latestContext.turn.querySelectorAll(
          '[id="code-block-viewer"]'
        ).length
      : 0;

  const turnCmContents =
    latestContext?.turn
      ? latestContext.turn.querySelectorAll(
          '.cm-content'
        ).length
      : 0;

  const turnPreBlocks =
    latestContext?.turn
      ? latestContext.turn.querySelectorAll(
          'pre'
        ).length
      : 0;

  const turnCodeNodes =
    latestContext?.turn
      ? latestContext.turn.querySelectorAll(
          'code'
        ).length
      : 0;

  return {
    build: CTB_RUNTIME_BUILD,
    copyMode:
      typeof copyMode !== 'undefined'
        ? copyMode
        : 'unknown',
    rolloutAssistants,
    turnKeys,
    assistantMarkdown,
    codeWidgets,
    codeEditors,
    cmLines,
    assistantSections,
    legacyAssistants,
    codeViewers,
    cmContents,
    preBlocks,
    codeNodes,
    latestContext:
      !!latestContext,
    turnCodeViewers,
    turnCmContents,
    turnPreBlocks,
    turnCodeNodes
  };
}

function chatgpt_formatResponseDiagnostics(diag) {
  return (
    'AI 응답을 찾을 수 없어요.\n' +
    '[' + diag.build + ']\n' +
    'rollout=' + diag.rolloutAssistants +
    ' / turns=' + diag.turnKeys +
    ' / markdown=' + diag.assistantMarkdown + '\n' +
    'widgets=' + diag.codeWidgets +
    ' / editors=' + diag.codeEditors +
    ' / lines=' + diag.cmLines + '\n' +
    'assistant=' + diag.assistantSections +
    ' / legacy=' + diag.legacyAssistants + '\n' +
    'viewer=' + diag.codeViewers +
    ' / cm=' + diag.cmContents +
    ' / pre=' + diag.preBlocks +
    ' / code=' + diag.codeNodes + '\n' +
    'turn viewer=' + diag.turnCodeViewers +
    ' / cm=' + diag.turnCmContents +
    ' / pre=' + diag.turnPreBlocks +
    ' / code=' + diag.turnCodeNodes
  );
}

function chatgpt_logResponseDebug() {
  const diag =
    chatgpt_collectResponseDiagnostics();

  window.__ctbLastResponseDiagnostic =
    chatgpt_formatResponseDiagnostics(diag);

  console.warn(
    '[CTB ChatGPT response debug]',
    diag
  );

  const statusEl =
    document.querySelector(
      '#ctb-ai-panel #ctb-status'
    );

  if (statusEl) {
    setPanelStatus(
      statusEl,
      window.__ctbLastResponseDiagnostic,
      'err'
    );
  }
}

function chatgpt_getResponse() {
  const context =
    chatgpt_getLatestAssistantContext();

  if (!context) {
    chatgpt_logResponseDebug();
    return null;
  }

  const assistant =
    context.assistant;

  const turn =
    context.turn;

  if (copyMode === 'code') {
    const candidates =
      chatgpt_getCodeBlockCandidates(
        assistant,
        turn
      );

    for (
      let index =
        candidates.length - 1;
      index >= 0;
      index -= 1
    ) {
      const text =
        chatgpt_extractCodeText(
          candidates[index]
        );

      if (text.trim()) {
        return text;
      }
    }

    chatgpt_logResponseDebug();
    return null;
  }

  const fullText =
    typeof assistant.innerText === 'string'
      ? assistant.innerText
      : assistant.textContent || '';

  const response =
    fullText.trim() || null;

  if (!response) {
    chatgpt_logResponseDebug();
  }

  return response;
}

function chatgpt_isVisible(el) {
 if (!el) return false;

 const style = window.getComputedStyle(el);

 if (
 style.display === 'none' ||
 style.visibility === 'hidden' ||
 Number(style.opacity) === 0
 ) {
 return false;
 }

 const rect = el.getBoundingClientRect();
 return rect.width > 0 && rect.height > 0;
}

// ChatGPT generation is signalled by its visible stop control. Reply text,
// search history, upload progress and the AI-TG panel are not generation state.
function chatgpt_isStreaming() {
  const buttons = document.querySelectorAll(
    'button[data-testid="stop-button"], button[data-testid="stop-generating-button"], ' +
    'button#composer-submit-button, button[aria-label*="stop" i], button[aria-label*="중지"]'
  );
  for (const button of buttons) {
    if (!chatgpt_isVisible(button) || button.closest(
      '[hidden],[aria-hidden="true"],[inert],nav,aside,[role="navigation"],' +
      'article,[data-testid^="conversation-turn-"],[data-message-author-role],[data-turn],pre,code'
    )) continue;
    if (button.matches('[data-testid="stop-button"],[data-testid="stop-generating-button"]')) return true;
    const label = (button.getAttribute('aria-label') || '').trim();
    if (!/^(?:stop(?: generating(?: response)?| response| responding| streaming)?|(?:(?:응답|답변)(?:\s*생성)?|생성|작성|출력)?\s*중지)(?:하기)?$/i.test(label)) continue;
    if (button.id === 'composer-submit-button') return true;
    const composer = chatgpt_getComposerForm(chatgpt_getInputEl());
    if (composer?.contains(button)) return true;
  }
  return false;
}

const ctbChainWatcher = {
  active: false,
  routeId: '',
  token: '',
  conversationUrl: '',
  baselineAssistant: null,
  baselineText: '',
  baselineUserCount: 0,
  candidateText: '',
  lastAttemptText: '',
  lastScrolledAssistant: null,
  lastTrace: '',
  recoveryUserKey: '',
  candidateSince: 0,
  startedAt: 0,
  timer: null,
  sending: false
};

function ctbChainTrace(status) {
  if (!ctbChainWatcher.active) return;
  if (ctbChainWatcher.lastTrace === status) return;

  ctbChainWatcher.lastTrace = status;

  ctbDiagEvent(
    'chain',
    status.startsWith('C: 완료보고')
      ? 'anchor_wait'
      : status.startsWith('새로고침')
        ? 'restore'
        : status.match(/^([A-N]):/)?.[1] || 'other'
  );

  const panel = document.getElementById('ctb-ai-panel');
  let el = panel?.querySelector('#ctb-chain-trace');

  if (panel && !el) {
    el = document.createElement('div');
    el.id = 'ctb-chain-trace';
    el.style.cssText =
      'font-size:10px;color:#a5b4fc;' +
      'line-height:1.35;margin-top:4px;' +
      'overflow-wrap:anywhere';

    panel.querySelector('#ctb-body')?.appendChild(el);
  }

  if (el) {
    el.textContent = '연속 감시: ' + status;
  }

  console.info('[CTB chain]', status);
}

function ctbChainCountUserMessages() {
  const nodes = Array.from(
    document.querySelectorAll(
      '[data-turn="user"],' +
      '[data-message-author-role="user"]'
    )
  );
  const turns = new Set();

  nodes.forEach(function(node) {
    turns.add(
      node.closest?.('[data-turn-key]') ||
      node.closest?.(
        '[data-testid^="conversation-turn-"]'
      ) ||
      node.closest?.('article') ||
      node
    );
  });

  return turns.size;
}

function ctbGetGptUserTurnSnapshotLegacy() {
  const nodes = Array.from(
    document.querySelectorAll(
      '[data-turn="user"],' +
      '[data-message-author-role="user"]'
    )
  ).filter(node => node.isConnected);

  const turns = new Map();

  for (const node of nodes) {
    const turn =
      node.closest('[data-turn-key]') ||
      node.closest('[data-testid^="conversation-turn-"]') ||
      node.closest('article') ||
      node;

    const message =
      node.matches('[data-message-author-role="user"]')
        ? node
        : node.querySelector(
            '[data-message-author-role="user"]'
          );

    const previous = turns.get(turn);

    const key =
      message?.getAttribute('data-message-id') ||
      turn.getAttribute('data-turn-key') ||
      previous?.key ||
      '';

    turns.set(turn, {
      turn: turn,
      message: message || previous?.message || node,
      key: key
    });
  }

  const entries = Array.from(turns.values());

  return {
    entries: entries,
    last: entries[entries.length - 1] || null
  };
}

function ctbGetGptUserTurnSnapshot() {
  const legacy = ctbGetGptUserTurnSnapshotLegacy();

  const selector =
    '[data-turn="user"],' +
    '[data-message-author-role="user"],' +
    '[data-chatgpt-search-unit-key$=":user"]';

  const nodes = Array.from(
    document.querySelectorAll(selector)
  ).filter(node =>
    node.isConnected &&
    !node.closest('[hidden],[aria-hidden="true"],[inert]')
  );

  const entries = [];
  const seen = new Set();

  for (const node of nodes) {
    const turn =
      node.closest('section[data-turn="user"]') ||
      node.closest('[data-turn-key]') ||
      node.closest('[data-testid^="conversation-turn-"]') ||
      node.closest('article') ||
      node;

    if (seen.has(turn)) continue;
    seen.add(turn);

    const message =
      turn.querySelector('[data-message-author-role="user"]') ||
      turn.querySelector('[data-chatgpt-search-unit-key$=":user"]') ||
      node;

    const old = legacy?.entries?.find(item =>
      item.turn === turn ||
      item.message === message
    );

    const ids = [
      old?.key,
      message.getAttribute('data-message-id'),
      turn.getAttribute('data-message-id'),
      turn.getAttribute('data-turn-key'),
      message.getAttribute('data-chatgpt-search-unit-key'),
      node.getAttribute('data-message-id'),
      node.getAttribute('data-turn-key')
    ].filter(value =>
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 256
    );

    const aliases = [...new Set(ids)];
    const key = aliases[0] || '';

    if (!key) continue;

    entries.push({
      ...old,
      turn,
      message,
      key,
      aliases
    });
  }

  if (!entries.length) return legacy;

  return {
    ...legacy,
    entries,
    last:entries[entries.length-1]
  };
}

function ctbGptSameUserTurn(a,b) {
  if (!a || !b) return false;

  if (
    a.turn && b.turn &&
    a.turn === b.turn
  ) return true;

  const keys = new Set(
    [a.key,...(a.aliases || [])].filter(Boolean)
  );

  return [b.key,...(b.aliases || [])]
    .filter(Boolean)
    .some(key => keys.has(key));
}

function ctbFindNewGptUserTurn(before,after) {
  const entries = after?.entries || [];
  const latest = entries[entries.length-1];

  if (!latest?.key) return null;

  const previous = before?.last;

  if (
    (before?.entries || []).some(item =>
      ctbGptSameUserTurn(item,latest)
    )
  ) {
    return null;
  }

  if (!previous) {
    return entries.length === 1
      ? latest : null;
  }

  if (
    entries.length >= 2 &&
    ctbGptSameUserTurn(
      previous,entries[entries.length-2]
    )
  ) {
    return latest;
  }

  return null;
}

function ctbFindConfirmedGptPost(
  baseline,
  current,
  expectedText,
  transferMode
) {
  const strict =
    ctbFindNewGptUserTurn(baseline,current);

  if (strict) return strict;

  // 본문을 직접 확인할 수 없는 첨부파일은
  // 기존 신규 메시지 검증 방식 유지.
  if (transferMode !== 'inline') return null;

  const latest = current?.last;

  if (
    !latest?.key ||
    !latest.turn?.isConnected ||
    (baseline?.entries || []).some(item =>
      ctbGptSameUserTurn(item,latest)
    ) ||
    !ctbGptPostedInlineMatches(
      latest,expectedText
    )
  ) return null;

  const previousAssistant =
    baseline?.assistantAnchor;

  if (
    !previousAssistant?.isConnected ||
    previousAssistant === latest.turn ||
    previousAssistant.contains(latest.turn) ||
    latest.turn.contains(previousAssistant)
  ) return null;

  const position =
    previousAssistant.compareDocumentPosition(
      latest.turn
    );

  if (
    position & Node.DOCUMENT_POSITION_DISCONNECTED ||
    !(position & Node.DOCUMENT_POSITION_FOLLOWING)
  ) return null;

  return latest;
}

function ctbGptPostedInlineMatchesLegacy(entry, expectedText) {
  const message = entry?.message;

  if (!message?.isConnected) return false;

  const body =
    message.querySelector(
      '[data-markdown-text-style="user-message"]'
    ) ||
    message.querySelector('.whitespace-pre-wrap') ||
    message;

  const candidates = [
    body.innerText || '',
    body.textContent || ''
  ];

  return candidates.some(function(text) {
    return chatgpt_normalizeComposerText(text) ===
      expectedText;
  });
}

function ctbGptPostedInlineMatches(entry, expectedText) {
  if (
    ctbGptPostedInlineMatchesLegacy(
      entry, expectedText
    )
  ) return true;

  const expected =
    chatgpt_normalizeComposerText(expectedText);

  const comparable =
    chatgpt_getComparableText(expected);

  if (!comparable) return false;

  const roots = Array.from(new Set([
    entry?.message,
    entry?.turn
  ])).filter(root => root?.isConnected);

  const selector =
    '[data-markdown-text-style="user-message"],' +
    '.whitespace-pre-wrap,' +
    '[data-testid="user-message"]';

  for (const root of roots) {
    const bodies = Array.from(
      root.querySelectorAll(selector)
    ).filter(node =>
      !node.closest(
        '[hidden],[aria-hidden="true"],[inert]'
      )
    );

    const outer = bodies.filter(node =>
      !bodies.some(other =>
        other !== node && other.contains(node)
      )
    );

    const candidates = outer.length === 1
      ? [outer[0],root]
      : [root];

    for (const body of candidates) {
      const values = [
        body.innerText,
        body.textContent,
        chatgpt_readCodeNodeText(body)
      ];

      if (values.some(value =>
        typeof value === 'string' &&
        (
          chatgpt_normalizeComposerText(value) === expected ||
          chatgpt_getComparableText(value) === comparable
        )
      )) return true;
    }
  }

  return false;
}

// A ProseMirror hint can have visible text while being excluded from editing.
// A single text node outside the marked, non-editable hint keeps the draft intact.
function ctbOnlyHints54(input) {
  if (!input?.matches?.('.ProseMirror[contenteditable="true"]') || input.value ||
      input.querySelector('img:not(.ProseMirror-separator),video,audio,iframe,canvas,[data-mention],[contenteditable="true"]')) return false;
  const walker = input.ownerDocument.createTreeWalker(input, 4);
  let found = false;
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.data) continue;
    const inside = selector => input.contains(text.parentElement.closest(selector));
    if (!inside('[contenteditable="false"]') || !inside('[aria-hidden="true"]') ||
        !inside('[data-placeholder],[data-lexical-placeholder],.placeholder,.ProseMirror-placeholder,[data-testid*="placeholder"]') ||
        !inside('.ProseMirror-widget,[data-slate-zero-width],[data-decoration],[data-suggestion],[data-autocomplete]')) return false;
    found = true;
  }
  return found;
}

function ctbAutoReturnText(input,trace=false) {
  if (ctbOnlyHints54(input)) return '';
  const shown=input.innerText;
  const visible=chatgpt_normalizeComposerText(shown);
  const raw=chatgpt_normalizeComposerText(input.textContent);

  const read=(code,value)=>{
    if (trace) ctbDiagEvent('draftSource',code);
    return value;
  };

  if (!visible.trim() && !raw.trim())
    return shown ? visible : raw;

  if (/^[\s\u200c\u200d\u2060]+$/.test(visible+raw))
    return read('format_only','');

  if (visible.trim())
    return read('visible',visible);

  if (typeof shown==='string' &&
      input.id==='prompt-textarea') {
    const it=input.ownerDocument.createTreeWalker(input,4);
    let found=false;

    for (let t=it.nextNode();t;t=it.nextNode()) {
      if (!chatgpt_normalizeComposerText(t.data).trim())
        continue;

      const p=t.parentElement;

      if (!p || p===input || p.childElementCount ||
          p.getAttribute('contenteditable')!=='false' ||
          (!p.hidden &&
           p.getAttribute('aria-hidden')!=='true') ||
          (!p.hasAttribute('data-placeholder') &&
           !p.hasAttribute('data-lexical-placeholder')))
        return read('dom_only',raw);

      found=true;
    }

    if (found) return read('editor_ui','');
  }

  return read('dom_only',raw);
}

function ctbReadAutoReturnInputState(url) {
  if (
    SITE !== 'chatgpt' ||
    normalizeAutoReturnConversationUrl(location.href) !== url
  ) return {state:'target'};

  if (chatgpt_pasteInput.__busy) {
    return {state:'busy'};
  }

  const input = chatgpt_getInputEl();

  if (!input) return {state:'missing'};

  const attachments = chatgpt_getAttachmentState(input);

  if (attachments.count || attachments.busy) {
    return {state:'attachment'};
  }

  if (chatgpt_isStreaming()) {
    return {state:'streaming'};
  }

  return {state:'ready',input};
}

async function ctbWaitForAutoReturnInput(
  url,
  baseline = ctbGetGptUserTurnSnapshot()
) {

  for (let attempt = 0; attempt <= 10; attempt++) {
    if (attempt > 0) {
      const current = ctbGetGptUserTurnSnapshot();

      if (
        !baseline?.last?.key ||
        !ctbGptSameUserTurn(baseline.last,current?.last) ||
        baseline.entries?.length !== current?.entries?.length
      ) return {state:'target'};
    }

    const result = ctbReadAutoReturnInputState(url);

    if (
      !['missing','streaming'].includes(result.state) ||
      attempt === 10 ||
      !baseline?.last?.key
    ) return result;

    await sleep(400);
  }

  return {state:'missing'};
}

async function ctbWaitForPrePasteTarget(
  readTarget,
  isAllowed
) {
  // 최초 1회 + 400ms 간격 추가 3회.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!isAllowed()) return null;

    const target = readTarget();

    if (target) return target;

    if (attempt < 3) {
      await sleep(400);
    }
  }

  return null;
}

function ctbInlineClickEvidenceAllowed(
  mode,verified,baseline,strict,posted,empty
) {
  return (
    mode === 'inline' &&
    verified === true &&
    !!baseline?.last?.key &&
    !!strict?.key &&
    strict === posted &&
    strict.turn?.isConnected === true &&
    empty === true
  );
}

async function ctbConfirmGptAutoReturnSend(
  baseline,
  expectedText,
  conversationUrl,
  transferMode,
  onConfirmed,
  readClickEvidence = () => false
) {
  const deadline = Date.now() + 30000;

  const diag = {
    at:Date.now(),
    mode:transferMode === 'attachment'
      ? 'attachment' : 'inline',
    baselineCount:baseline?.entries?.length || 0,
    currentCount:0,
    latestKey:false,
    inputPresent:false,
    composerEmpty:false,
    attachmentCount:0,
    attachmentBusy:false,
    strictPost:false,
    confirmedPost:false,
    bodyMatched:false,
    assistantAfter:false,
    verifiedInlineClick:false,
    acceptedByClickEvidence:false,
    outcome:'pending'
  };

  const finish = outcome => {
    diag.outcome = outcome;
    ctbDiagConfirmation = {...diag};

    if (outcome !== 'ok') {
      try {
        sessionStorage.setItem(
          'ctb_last_confirmation_failure_v1',
          JSON.stringify(diag)
        );
      } catch {}
    }

    ctbDiagEvent('confirmation',outcome);
    return outcome === 'ok';
  };

  while (Date.now() < deadline) {
    if (
      normalizeAutoReturnConversationUrl(
        location.href
      ) !== conversationUrl
    ) {
      return finish('conversation_changed');
    }

    const input = chatgpt_getInputEl();

    const attachment = input
      ? chatgpt_getAttachmentState(input)
      : {count:0,busy:false};

    const empty = !!input &&
      chatgpt_normalizeComposerText(
        ctbAutoReturnText(input)
      ) === '' &&
      attachment.count === 0 &&
      !attachment.busy;

    const current = ctbGetGptUserTurnSnapshot();

    const strict =
      ctbFindNewGptUserTurn(baseline,current);

    const posted = ctbFindConfirmedGptPost(
      baseline,
      current,
      expectedText,
      transferMode
    );

    const matched = !!posted && (
      transferMode === 'attachment' ||
      (
        transferMode === 'inline' &&
        ctbGptPostedInlineMatches(
          posted,expectedText
        )
      )
    );

    const context =
      chatgpt_getLatestAssistantContext();

    const assistant =
      context?.message ||
      context?.assistant ||
      context?.turn;

    let assistantAfter = false;

    if (
      posted?.turn?.isConnected &&
      assistant?.isConnected &&
      posted.turn !== assistant &&
      !posted.turn.contains(assistant) &&
      !assistant.contains(posted.turn)
    ) {
      const position =
        posted.turn.compareDocumentPosition(assistant);

      assistantAfter =
        !(position & Node.DOCUMENT_POSITION_DISCONNECTED) &&
        !!(position & Node.DOCUMENT_POSITION_FOLLOWING);
    }

    const verifiedInlineClick =
      readClickEvidence() === true;

    const acceptedByClickEvidence =
      ctbInlineClickEvidenceAllowed(
        transferMode,
        verifiedInlineClick,
        baseline,
        strict,
        posted,
        empty
      );

    Object.assign(diag,{
      at:Date.now(),
      currentCount:current?.entries?.length || 0,
      latestKey:!!current?.last?.key,
      inputPresent:!!input,
      composerEmpty:empty,
      attachmentCount:attachment.count,
      attachmentBusy:attachment.busy,
      strictPost:!!strict,
      confirmedPost:!!posted,
      bodyMatched:matched,
      assistantAfter,
      verifiedInlineClick,
      acceptedByClickEvidence
    });

    ctbDiagConfirmation = {...diag};

    // 첨부파일 전송의 기존 확인 조건 유지.
    // 인라인은 정확한 신규 본문과 후속 GPT 응답이
    // 확인된 경우 입력창 초기화 지연에 의존하지 않음.
    if (
      posted &&
      (
        acceptedByClickEvidence ||
        (
          matched &&
          (
            empty ||
            (
              transferMode === 'inline' &&
              assistantAfter
            )
          )
        )
      )
    ) {
      if (typeof onConfirmed === 'function') {
        onConfirmed(posted);
      }

      return finish('ok');
    }

    await sleep(250);
  }

  return finish(
    !diag.confirmedPost
      ? 'new_post_unconfirmed'
      : !diag.bodyMatched
        ? 'body_mismatch'
        : 'composer_unconfirmed'
  );
}

function ctbChainStopWatcher() {
  if (ctbChainWatcher.active) {
    ctbDiagEvent('watcher','stopped');
  }

  if (ctbChainWatcher.timer) {
    clearInterval(ctbChainWatcher.timer);
  }

  ctbChainWatcher.active = false;
  ctbChainWatcher.timer = null;
  ctbChainWatcher.sending = false;
  ctbChainWatcher.routeId = '';
  ctbChainWatcher.token = '';
  ctbChainWatcher.candidateRoot = null;
  ctbChainWatcher.lastAttemptText = '';
  ctbChainWatcher.recoveryUserKey = '';
  ctbChainWatcher.verifiedRecoveryBody='';
}

function ctbChainRequestStop(reason) {
  if (
    !ctbChainWatcher.active ||
    ctbChainWatcher.sending
  ) {
    return;
  }

  ctbChainWatcher.sending = true;

  chrome.runtime.sendMessage(
    {
      action: 'ctbAutoChainStop',
      routeId: ctbChainWatcher.routeId,
      token: ctbChainWatcher.token,
      reason: reason || 'gpt_response_not_instruction'
    },
    function() {
      void chrome.runtime.lastError;
      ctbChainStopWatcher();
    }
  );
}

function ctbFindRecoveryAnchor(snapshot, key) {
  if (!key || !snapshot?.last?.turn?.isConnected) {
    return null;
  }

  const matches = (snapshot.entries || []).filter(
    item =>
      item.turn?.isConnected &&
      [item.key, ...(item.aliases || [])].includes(key)
  );

  if (matches.length !== 1) return null;

  const anchor = matches[0];
  const latest = snapshot.last;

  if (ctbGptSameUserTurn(anchor, latest)) {
    return anchor;
  }

  if (
    anchor.turn.contains(latest.turn) ||
    latest.turn.contains(anchor.turn)
  ) return null;

  return (
    anchor.turn.compareDocumentPosition(latest.turn) &
    Node.DOCUMENT_POSITION_FOLLOWING
  ) ? anchor : null;
}

function ctbRecoveryAllowsAssistant(
  snapshot,
  recoveryUserKey,
  assistant,
  requireLatest=false
) {
  const anchor = ctbFindRecoveryAnchor(
    snapshot, recoveryUserKey
  );

  const user = snapshot?.last;

  if (
    (requireLatest && anchor!==user) ||
    !anchor ||
    !user?.turn?.isConnected ||
    !assistant?.isConnected
  ) return false;

  if (
    user.turn === assistant ||
    user.turn.contains(assistant) ||
    assistant.contains(user.turn)
  ) return false;

  return !!(
    user.turn.compareDocumentPosition(assistant) &
    Node.DOCUMENT_POSITION_FOLLOWING
  );
}

let ctbInitialFindTrace = '';

function ctbReadLatestButtonRun(
  context = chatgpt_getLatestAssistantContext()
) {
  if (!context) return null;

  const text = ctbChainGetInstruction(context);

  if (!text) return null;

  const candidates = chatgpt_getCodeBlockCandidates(
    context.assistant,
    context.turn
  );

  const node = candidates.slice().reverse().find(
    item =>
      !item.closest(
        '[hidden],[aria-hidden="true"],[inert]'
      ) &&
      ctbChainNormalizeText(
        chatgpt_extractCodeText(item)
      ) === text
  );

  ctbDiagScan.root = !!node;

  if (!node) return null;

  const root =
    node.closest('[data-markdown-copy="code-block"]') ||
    node.closest('[id="code-block-viewer"]') ||
    node.closest('pre') ||
    node;

  return {root, text};
}

function ctbChainFindNewRunBox(initialUserKey = '') {
  if (initialUserKey === 'auto-button-v1') {
    return ctbReadLatestButtonRun();
  }

  const trace = message => {
    if (initialUserKey) {
      ctbInitialFindTrace = message;
    } else {
      ctbChainTrace(message);
    }
  };

  if (!initialUserKey && !ctbChainWatcher.active) {
    return null;
  }

  if (
    !initialUserKey &&
    ctbChainWatcher.verifiedRecoveryBody
  ) {
    const snapshot=ctbGetGptUserTurnSnapshot();
    const latest=snapshot.last;
    const expected=ctbChainWatcher.verifiedRecoveryBody;

    if (
      !latest?.turn?.isConnected ||
      ctbFindRecoveryAnchor(
        snapshot,
        ctbChainWatcher.recoveryUserKey
      )!==latest ||
      !ctbRecoveryBodies(latest).includes(expected) ||
      snapshot.entries.some(e=>
        e!==latest &&
        ctbRecoveryBodies(e).includes(expected)
      )
    ) {
      trace('C: 완료보고 본문 재확인 대기');
      return null;
    }
  }
  const context = chatgpt_getLatestAssistantContext();

  const assistant =
    context?.message ||
    context?.assistant ||
    context?.turn;

  if (!assistant?.isConnected) {
    trace('B: GPT 답변 DOM 없음');
    return null;
  }

  const recoveryKey =
    initialUserKey ||
    ctbChainWatcher.recoveryUserKey;

  if (recoveryKey) {
    if (!ctbRecoveryAllowsAssistant(
      ctbGetGptUserTurnSnapshot(),
      recoveryKey,
      assistant,
      !initialUserKey
    )) {
      trace('C: 완료보고 이후 신규 답변 대기');
      return null;
    }
  } else {
    const baseline =
      ctbChainWatcher.baselineAssistant;

    if (baseline?.isConnected) {
      if (
        baseline === assistant ||
        baseline.contains(assistant) ||
        assistant.contains(baseline)
      ) {
        trace('C: 기존 GPT 답변');
        return null;
      }

      if (!(
        baseline.compareDocumentPosition(assistant) &
        Node.DOCUMENT_POSITION_FOLLOWING
      )) {
        trace('D: GPT 답변 순서 불일치');
        return null;
      }
    } else if (
      ctbChainNormalizeText(
        context.assistant?.textContent || ''
      ) === ctbChainWatcher.baselineText
    ) {
      trace('E: 기존 답변 본문');
      return null;
    }
  }

  const next = ctbReadLatestButtonRun(context);

  if (!next) {
    trace('F: 유효한 신규 /run 대기');
    return null;
  }

  trace('H: 유효한 /run 발견');

  return next;
}

function ctbGetStrictDomCopyText(next) {
  const root = next?.root;

  if (
    !root?.isConnected ||
    !root.matches(
      'pre, [data-markdown-copy="code-block"]'
    )
  ) {
    return '';
  }

  const virtualSelector =
    '.cm-editor, .cm-scroller, .cm-content, .cm-line, ' +
    '[contenteditable="true"], [role="textbox"]';

  if (
    root.matches(virtualSelector) ||
    root.querySelector(virtualSelector) ||
    root.closest(
      '[hidden], [aria-hidden="true"], [inert]'
    )
  ) {
    return '';
  }

  const nodes = Array.from(
    root.querySelectorAll('pre > code')
  );

  if (nodes.length !== 1) {
    return '';
  }

  const code = nodes[0];

  if (
    !code.isConnected ||
    code.closest(
      '[hidden], [aria-hidden="true"], [inert]'
    ) ||
    code.querySelector(
      'br, pre, code, ' +
      '[data-markdown-copy="exclude"]'
    )
  ) {
    return '';
  }

  const raw = normalizeBridgeText(
    code.textContent || ''
  );

  if (
    !ctbChainIsRunInstruction(raw) ||
    ctbChainNormalizeText(raw) !==
      ctbChainNormalizeText(next.text)
  ) {
    return '';
  }

  return raw;
}

function ctbChainScrollLastTurn() {
  try {
    const context = chatgpt_getLatestAssistantContext();

    const target =
      context?.message ||
      context?.turn ||
      context?.assistant;

    if (target?.isConnected) {
      target.scrollIntoView({
        block: 'end',
        behavior: 'instant'
      });
    }

    let scroller = target?.parentElement || null;

    while (scroller && scroller !== document.body) {
      if (
        scroller.clientHeight > 150 &&
        scroller.scrollHeight >
          scroller.clientHeight + 80
      ) {
        scroller.scrollTop = scroller.scrollHeight;
        return;
      }

      scroller = scroller.parentElement;
    }

    const candidates = Array.from(
      document.querySelectorAll(
        'main [class*="overflow-y-auto"],' +
        'main [class*="overflow-auto"],' +
        'main [data-testid*="scroll"]'
      )
    ).filter(node =>
      node.clientHeight > 150 &&
      node.scrollHeight > node.clientHeight + 80
    );

    candidates.sort(
      (a, b) => b.clientHeight - a.clientHeight
    );

    if (candidates[0]) {
      candidates[0].scrollTop =
        candidates[0].scrollHeight;
    }
  } catch (error) {
    // 스크롤 실패는 실행 지침 감지를 차단하지 않는다.
  }
}

function ctbRecoveryBodies(entry) {
  const root=entry?.message;

  if (!root?.isConnected) return [];

  let body=root.querySelector(
    '[data-markdown-text-style="user-message"]'
  );

  if (!body) {
    body=root.querySelector('.whitespace-pre-wrap');
  }

  if (!body) {
    body=root.querySelector(
      '[data-testid="user-message"]'
    );
  }

  if (!body) body=root;

  const values=[
    body.innerText,
    body.textContent
  ];

  return [...new Set(
    values
      .filter(x=>typeof x==='string')
      .map(chatgpt_normalizeComposerText)
      .filter(Boolean)
  )];
}
async function ctbResolveGptAnchor(snapshot,route) {
  const latest=snapshot?.last;
  const entries=snapshot?.entries ?? [];
  const fail=reason=>({key:'',reason});

  if (!latest?.turn?.isConnected) {
    return fail('anchor_missing');
  }

  if (!latest.key) {
    return fail('anchor_missing');
  }

  const proof=route.gptProof ?? {};

  const keys=[...new Set([
    route.recoveryUserKey,
    ...(Array.isArray(proof.aliases)
      ? proof.aliases
      : [])
  ].filter(Boolean))];

  const hits=entries.filter(e=>
    e.turn?.isConnected &&
    [e.key,...(e.aliases ?? [])]
      .some(k=>keys.includes(k))
  );

  if (hits.length>1) {
    return fail('anchor_multiple');
  }

  if (hits.length===1 && hits[0]!==latest) {
    return fail('anchor_not_latest');
  }

  const primary=[
    latest.key,
    ...(latest.aliases ?? [])
  ].includes(route.recoveryUserKey);

  const digest=proof.digest ?? '';

  if (digest!=='') {
    if (
      typeof digest!=='string' ||
      !/^[a-f0-9]{64}$/.test(digest)
    ) {
      return fail('anchor_changed');
    }

    const bodies=ctbRecoveryBodies(latest);

    if (!bodies.length) {
      return fail('anchor_missing');
    }

    for (const value of bodies) {
      const actual=await ctbPendingDigest(value);

      if (actual!==digest) continue;

      const duplicate=entries.some(e=>
        e!==latest &&
        e.turn?.isConnected &&
        ctbRecoveryBodies(e).includes(value)
      );

      if (duplicate) {
        return fail('anchor_multiple');
      }

      return {
        key:latest.key,
        reason:hits.length===0
          ? 'anchor_digest'
          : primary
            ? 'anchor_primary'
            : 'anchor_alias',
        value
      };
    }

    return fail('anchor_changed');
  }

  if (hits.length!==1) {
    return fail('anchor_missing');
  }

  return {
    key:latest.key,
    reason:primary
      ? 'anchor_primary'
      : 'anchor_alias'
  };
}
async function ctbRestoreGptChain(route) {
  if (
    SITE !== 'chatgpt' ||
    !route ||
    route.status !== 'awaiting_gpt' ||
    route.phase !== 'waiting_gpt_response' ||
    route.chainEnabled !== true ||
    !route.routeId ||
    !route.token ||
    typeof route.recoveryUserKey !== 'string' ||
    !route.recoveryUserKey ||
    normalizeAutoReturnConversationUrl(location.href) !==
      route.sourceConversationUrl
  ) {
    return {
      ok: false,
      error: 'gpt_recovery_route_invalid'
    };
  }

  const watcher=ctbChainWatcher;

  const sameRoute=()=>
    watcher.active &&
    watcher.routeId===route.routeId &&
    watcher.token===route.token;

  if (watcher.active && !sameRoute()) {
    return {
      ok:false,
      error:'gpt_watcher_conflict'
    };
  }

  if (chatgpt_pasteInput.__busy) {
    return {
      ok:false,
      error:'gpt_transfer_busy'
    };
  }

  if (
    sameRoute() &&
    (watcher.sending || watcher.lastAttemptText)
  ) {
    return {
      ok:false,
      error:'gpt_transfer_busy'
    };
  }

  const wasActive=sameRoute();
  const originalStartedAt=watcher.startedAt;

  const initial=ctbGetGptUserTurnSnapshot();
  const proof=await ctbResolveGptAnchor(initial,route);
  const snapshot=ctbGetGptUserTurnSnapshot();
  const latest=snapshot.last;

  if (
    normalizeAutoReturnConversationUrl(location.href)!==
      route.sourceConversationUrl ||
    chatgpt_pasteInput.__busy ||
    watcher.sending ||
    watcher.lastAttemptText ||
    (watcher.active && !sameRoute()) ||
    (wasActive && !sameRoute()) ||
    (!wasActive && watcher.active) ||
    (wasActive && watcher.startedAt!==originalStartedAt)
  ) {
    return {
      ok:false,
      error:'gpt_transfer_busy'
    };
  }

  const valid=Boolean(
    proof.key &&
    latest?.turn?.isConnected &&
    latest.key===proof.key &&
    latest.turn===initial.last?.turn &&
    ctbFindRecoveryAnchor(snapshot,proof.key)===latest &&
    (
      !proof.value ||
      (
        ctbRecoveryBodies(latest).includes(proof.value) &&
        !snapshot.entries.some(e=>
          e!==latest &&
          ctbRecoveryBodies(e).includes(proof.value)
        )
      )
    )
  );

  if (!valid) {
    if (sameRoute()) {
      ctbChainStopWatcher();
    }

    ctbDiagEvent(
      'restore',
      proof.key?'anchor_changed':proof.reason
    );

    if (!latest && !chatgpt_isStreaming()) {
      ctbChainScrollLastTurn();
    }

    return {
      ok:false,
      error:'gpt_recovery_anchor_unconfirmed',
      countable:!chatgpt_isStreaming() &&
        ctbGptRefreshDomReady()
    };
  }

  ctbDiagEvent('restore',proof.reason);

  if (sameRoute()) {
    watcher.recoveryUserKey=proof.key;
    watcher.verifiedRecoveryBody=proof.value ?? '';

    return {
      ok:true,
      restored:false
    };
  }

  ctbChainStartWatcher({
    routeId:route.routeId,
    token:route.token,
    conversationUrl:route.sourceConversationUrl,
    baselineAssistant:null,
    baselineText:'',
    baselineUserCount:snapshot.entries.length,
    recoveryUserKey:proof.key,
    verifiedRecoveryBody:proof.value ?? ''
  });

  ctbChainTrace('새로고침 이후 연속 감시 복원');

  return {
    ok:true,
    restored:true
  };
}

const CTB_GPT_REFRESH_KEY =
  'bridge_gpt_auto_refresh_v1';

const CTB_GPT_REFRESH_CHECKPOINT =
  'ctb_gpt_refresh_checkpoint_v1';

const ctbGptRefreshDocumentId =
  SITE === 'chatgpt'
    ? crypto.randomUUID()
    : '';

function ctbGetRefreshCheckpoint(config, previous, now) {
  const minutes = Number(config?.minutes);

  const interval =
    Number.isInteger(minutes) &&
    minutes >= 1 &&
    minutes <= 120
      ? minutes * 60000
      : 180000;

  if (
    previous?.epoch === config.epoch &&
    Number.isFinite(previous.nextAt) &&
    previous.nextAt > 0
  ) {
    return previous;
  }

  return {
    epoch: config.epoch,
    nextAt: now + interval
  };
}

function ctbReadRefreshCheckpoint() {
  try {
    return JSON.parse(
      sessionStorage.getItem(
        CTB_GPT_REFRESH_CHECKPOINT
      ) || 'null'
    );
  } catch {
    return null;
  }
}

function ctbSaveRefreshCheckpoint(value) {
  try {
    sessionStorage.setItem(
      CTB_GPT_REFRESH_CHECKPOINT,
      JSON.stringify(value)
    );
    return true;
  } catch {
    return false;
  }
}

function ctbGptRefreshDomReady() {
  if (
    SITE !== 'chatgpt' ||
    !/(?:^|\/)c\/[a-zA-Z0-9-]+\/?$/
      .test(location.pathname)
  ) {
    return false;
  }

  const verification = Array.from(
    document.querySelectorAll(
      'iframe[src*="challenges.cloudflare.com"],' +
      'iframe[src*="captcha"],' +
      '#challenge-form'
    )
  ).some(chatgpt_isVisible);

  if (verification) return false;

  const input = chatgpt_getInputEl();

  return !!(
    input &&
    chatgpt_getComposerForm(input)
  );
}

let ctbRefreshIdleSince = null;

function ctbTrackRefreshIdle(streaming, now = Date.now()) {
  if (streaming !== false) {
    ctbRefreshIdleSince = null;
    return false;
  }

  if (
    ctbRefreshIdleSince === null ||
    now < ctbRefreshIdleSince
  ) {
    ctbRefreshIdleSince = now;
  }

  return now - ctbRefreshIdleSince >= 10000;
}

function ctbRefreshGenerationSafe() {
  try {
    return ctbTrackRefreshIdle(chatgpt_isStreaming());
  } catch {
    return ctbTrackRefreshIdle(true);
  }
}

function ctbGptRefreshComposerSafe() {
  if (!ctbGptRefreshDomReady()) return false;

  const input = chatgpt_getInputEl();

  if (!input) return false;

  const attachments =
    chatgpt_getAttachmentState(input);

  const active = document.activeElement;

  if (
    active &&
    active !== input &&
    !input.contains(active) &&
    active.matches(
      'input,textarea,[contenteditable="true"]'
    )
  ) {
    return false;
  }

  return (
    ctbRefreshGenerationSafe() &&
    !chatgpt_pasteInput.__busy &&
    chatgpt_normalizeComposerText(
      getContentEditablePlainText(input)
    ) === '' &&
    attachments.count === 0 &&
    !attachments.busy
  );
}

const CTB_INITIAL_AUTO_KEY =
  'bridge_initial_auto_run_v1';

const CTB_INITIAL_AUTO_CHECKPOINT =
  'ctb_initial_auto_checkpoint_v1';

function ctbInitialAutoAdvance(
  previous,
  config,
  url,
  snapshot,
  streaming
) {
  const latest = snapshot?.last;
  const userKey = latest?.key || '';

  if (!userKey || !url || !config?.epoch) {
    return null;
  }

  if (
    !previous ||
    previous.epoch !== config.epoch ||
    previous.url !== url
  ) {
    return {
      epoch: config.epoch,
      url: url,
      userKey: userKey,
      pending: streaming === true
    };
  }

  if (previous.userKey === userKey) {
    return previous;
  }

  const previousIndex =
    snapshot.entries.findIndex(
      item => item.key === previous.userKey
    );

  return {
    epoch: config.epoch,
    url: url,
    userKey: userKey,

    // 기존 사용자 메시지보다 뒤에 생성된 경우만 인정.
    pending:
      previousIndex >= 0 &&
      previousIndex < snapshot.entries.length - 1
  };
}

function ctbReadInitialAutoCheckpoint() {
  try {
    return JSON.parse(
      sessionStorage.getItem(
        CTB_INITIAL_AUTO_CHECKPOINT
      ) || 'null'
    );
  } catch {
    return null;
  }
}

function ctbSaveInitialAutoCheckpoint(value) {
  try {
    sessionStorage.setItem(
      CTB_INITIAL_AUTO_CHECKPOINT,
      JSON.stringify(value)
    );

    return true;
  } catch {
    return false;
  }
}

function ctbChainStartWatcher(options) {
  ctbChainStopWatcher();

  if (
    SITE !== 'chatgpt' ||
    !options?.routeId ||
    !options?.token ||
    !options?.conversationUrl
  ) {
    return;
  }

  ctbChainWatcher.active = true;
  ctbChainWatcher.routeId = options.routeId;
  ctbChainWatcher.token = options.token;
  ctbChainWatcher.conversationUrl =
    options.conversationUrl;
  ctbChainWatcher.recoveryUserKey =
    typeof options.recoveryUserKey === 'string'
      ? options.recoveryUserKey
      : '';
  ctbChainWatcher.verifiedRecoveryBody=
    options.verifiedRecoveryBody ?? '';
  ctbChainWatcher.baselineAssistant =
    options.baselineAssistant || null;
  ctbChainWatcher.lastScrolledAssistant =
    ctbChainWatcher.baselineAssistant;
  ctbChainWatcher.baselineText =
    options.baselineText || '';
  ctbChainWatcher.baselineUserCount =
    Number(options.baselineUserCount || 0);
  ctbChainWatcher.candidateText = '';
  ctbChainWatcher.lastAttemptText = '';
  ctbChainWatcher.candidateRoot = null;
  ctbChainWatcher.candidateSince = 0;
  ctbChainWatcher.startedAt = Date.now();
  ctbChainWatcher.sending = false;
  ctbChainWatcher.lastTrace = '';
  ctbChainTrace('A: 감시 시작');

  setTimeout(function() {
    if (ctbChainWatcher.active) {
      ctbChainScrollLastTurn();
    }
  }, 300);

  ctbChainWatcher.timer = setInterval(
    function() {
      if (
        !ctbChainWatcher.active ||
        ctbChainWatcher.sending
      ) {
        return;
      }

      if (
        normalizeAutoReturnConversationUrl(location.href) !==
        ctbChainWatcher.conversationUrl
      ) {
        ctbChainWatcher.candidateSince = 0;
        return;
      }

      if (chatgpt_isStreaming()) {
        ctbChainWatcher.candidateSince = 0;
        ctbChainTrace('I: GPT 작성 중');
        return;
      }

      let next;
      try {
        next = ctbChainFindNewRunBox();
      } catch {
        ctbDiagEvent('watcher','scan_exception');
        return;
      }

      if (!next) {
        ctbChainWatcher.candidateRoot = null;
        ctbChainWatcher.candidateText = '';
        ctbChainWatcher.candidateSince = 0;

        const context = chatgpt_getLatestAssistantContext();
        const identity =
          context?.message || context?.assistant || null;

        if (
          identity &&
          identity !== ctbChainWatcher.baselineAssistant &&
          identity !== ctbChainWatcher.lastScrolledAssistant
        ) {
          ctbChainWatcher.lastScrolledAssistant = identity;
          ctbChainScrollLastTurn();
        }

        return;
      }

      if (next.text === ctbChainWatcher.lastAttemptText) {
        return;
      }

      if (
        next.text !== ctbChainWatcher.candidateText ||
        !ctbChainWatcher.candidateSince
      ) {
        ctbChainWatcher.candidateRoot = next.root;
        ctbChainWatcher.candidateText = next.text;
        ctbChainWatcher.candidateSince = Date.now();

        ctbChainScrollLastTurn();
        ctbChainTrace('J: /run 안정화 3초 확인 중');
        return;
      }

      if (
        Date.now() - ctbChainWatcher.candidateSince < 3000
      ) {
        return;
      }

      ctbChainWatcher.lastAttemptText = next.text;
      ctbChainWatcher.sending = true;
      const routeId = ctbChainWatcher.routeId;
      const token = ctbChainWatcher.token;

      ctbChainTrace('K: Telegram 전송 요청');
      chrome.runtime.sendMessage(
        {
          action: 'ctbAutoChainNext',
          routeId: routeId,
          token: token
        },
        function(response) {
          const runtimeError = chrome.runtime.lastError;

          ctbDiagEvent(
            'dispatch',
            runtimeError
              ? 'runtime_error'
              : response?.ok === true
                ? 'ok'
                : 'failed'
          );

          if (
            !ctbChainWatcher.active ||
            ctbChainWatcher.routeId !== routeId ||
            ctbChainWatcher.token !== token
          ) return;

          if (runtimeError || response?.ok !== true) {
            note12(runtimeError?'연결':response?.error,ctbChainWatcher.conversationUrl);ctbChainTrace(
              'L: 전송 실패 · ' +
              String(
                runtimeError?.message ||
                response?.error ||
                '응답 불명확'
              ).slice(0, 120)
            );
            console.warn(
              '[CTB] Auto chain dispatch failed:',
              runtimeError?.message ||
                response?.error ||
                'Unknown dispatch failure'
            );

            if (
              !runtimeError &&
              response?.ok === false &&
              ctbChainWatcher.active &&
              ctbChainWatcher.routeId === routeId &&
              ctbChainWatcher.token === token
            ) {
              // 실패한 지침은 lastAttemptText로 재전송 차단.
              // 새로운 GPT 지침은 다시 감시한다.
              ctbChainWatcher.sending = false;
              ctbChainWatcher.candidateRoot = null;
              ctbChainWatcher.candidateText = '';
              ctbChainWatcher.candidateSince = 0;
            }

            // 응답 자체가 불명확하면 sending=true를 유지해
            // 중복 및 불확실한 후속 전송을 차단한다.
            return;
          }

          ctbChainTrace('M: 전송 접수 성공');
          ctbChainStopWatcher();
        }
      );
    },
    1000
  );
}

const CHATGPT_SEND_SELECTORS = [
  '#composer-submit-button',
  'button[data-testid="send-button"]',
  'button[type="submit"]',
  'button[aria-label="Send prompt"]',
  'button.composer-submit-btn'
];

function chatgpt_getInputEl() {
  const selectors = [
    '#prompt-textarea',
    'div[contenteditable="true"][data-lexical-editor]',
    'form div[contenteditable="true"]'
  ];

  for (const selector of selectors) {
    const inputs = Array.from(
      document.querySelectorAll(selector)
    ).filter(input =>
      input.isConnected &&
      input.isContentEditable &&
      !input.closest(
        '[hidden],[aria-hidden="true"],[inert]'
      ) &&
      chatgpt_isVisible(input)
    );

    if (inputs.length === 1) return inputs[0];
    if (inputs.length > 1) return null;
  }

  return null;
}

function chatgpt_getComposerForm(input) {
  if (input && input.isConnected) {
    return (
      input.closest('form') ||
      input.closest(
        '[data-type="unified-composer"]'
      ) ||
      input.closest(
        '[data-testid*="composer"]'
      ) ||
      input.parentElement ||
      null
    );
  }

  return (
    document.querySelector(
      'form[data-type="unified-composer"]'
    ) ||
    null
  );
}

function chatgpt_getComposerObserverScope(input) {
  if (!input || !input.isConnected) {
    return null;
  }

  const form =
    chatgpt_getComposerForm(input);

  return (
    form ||
    input.parentElement ||
    null
  );
}

function chatgpt_isSendButtonReady(button) {
  if (!button || !button.isConnected) {
    return false;
  }

  if (
    button.disabled ||
    button.getAttribute('aria-disabled') === 'true'
  ) {
    return false;
  }

  const rect =
    button.getBoundingClientRect();

  if (
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return false;
  }

  const style =
    window.getComputedStyle(button);

  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.pointerEvents === 'none'
  ) {
    return false;
  }

  return true;
}

function chatgpt_findSendButton(
 input,
 composerRoot,
 readyOnly = false
) {
 const form =
 input?.closest?.('form') ||
 composerRoot?.closest?.('form') ||
 (
 composerRoot?.matches?.('form')
 ? composerRoot
 : null
 );

 const scopes = [];

 if (form) {
 scopes.push(form);
 }

 if (
 composerRoot &&
 composerRoot !== form
 ) {
 scopes.push(composerRoot);
 }

 for (const scope of scopes) {
 for (
 const selector
 of CHATGPT_SEND_SELECTORS
 ) {
 const buttons =
 Array.from(
 scope.querySelectorAll(selector)
 );

 for (const button of buttons) {
 if (!button || !button.isConnected) {
 continue;
 }

 const testId =
 button.getAttribute(
 'data-testid'
 ) || '';

 const ariaLabel =
 button.getAttribute(
 'aria-label'
 ) || '';

 if (
 testId === 'stop-button' ||
 /stop/i.test(ariaLabel)
 ) {
 continue;
 }

 if (
 readyOnly &&
 !chatgpt_isSendButtonReady(button)
 ) continue;

 return button;
 }
 }
 }

 return null;
}

function chatgpt_getReadySendButton(input) {
 const composerRoot =
 chatgpt_getComposerForm(input);

 const button =
 chatgpt_findSendButton(
 input,
 composerRoot
 );

 return chatgpt_isSendButtonReady(button)
 ? button
 : null;
}

function chatgpt_collectSendDiagnostics(
 input,
 composerRoot,
 state
) {
 const form =
 input?.closest?.('form') ||
 composerRoot?.closest?.('form') ||
 (
 composerRoot?.matches?.('form')
 ? composerRoot
 : null
 );

 const scopes = [];

 if (form) {
 scopes.push(form);
 }

 if (
 composerRoot &&
 composerRoot !== form
 ) {
 scopes.push(composerRoot);
 }

 const seenButtons =
 new Set();

 const sendButtons =
 [];

 scopes.forEach(function(scope) {
 CHATGPT_SEND_SELECTORS.forEach(function(selector) {
 Array.from(
 scope.querySelectorAll(selector)
 ).forEach(function(button) {
 const testId =
 button?.getAttribute?.(
 'data-testid'
 ) || '';

 const ariaLabel =
 button?.getAttribute?.(
 'aria-label'
 ) || '';

 if (
 button &&
 button.isConnected &&
 testId !== 'stop-button' &&
 !/stop/i.test(ariaLabel) &&
 !seenButtons.has(button)
 ) {
 seenButtons.add(button);
 sendButtons.push(button);
 }
 });
 });
 });

 const readyButtons =
 sendButtons.filter(
 chatgpt_isSendButtonReady
 );

 return {
 build: CTB_RUNTIME_BUILD,
 inputFound:
 !!input,
 composerFound:
 !!composerRoot,
 inputTextLength:
 input
 ? (
 typeof input.value === 'string'
 ? input.value.length
 : (input.textContent || '').length
 )
 : 0,
 sendButtonCount:
 sendButtons.length,
 readySendButtonCount:
 readyButtons.length,
 composerSubmit:
 composerRoot
 ? composerRoot.querySelectorAll(
 '#composer-submit-button'
 ).length
 : 0,
 formSubmit:
 composerRoot
 ? composerRoot.querySelectorAll(
 'button[type="submit"]'
 ).length
 : 0,
 payloadChanged:
 !!state?.payloadChanged,
 mutationSeen:
 !!state?.mutationSeen,
 attachmentChanged:
 !!state?.attachmentChanged,
 sendBecameReady:
 !!state?.sendBecameReady,
 busy:
 !!state?.busy
 };
}

function chatgpt_formatSendDiagnostics(diag) {
 const yesNo = function(value) {
 return value ? 'YES' : 'NO';
 };

 return (
 'ChatGPT 자동 전송 실패 [' +
 diag.build + ']\n' +
 'input=' + yesNo(diag.inputFound) + '\n' +
 'composer=' + yesNo(diag.composerFound) + '\n' +
 'send=' + diag.sendButtonCount +
 ' / ready=' + diag.readySendButtonCount + '\n' +
 'composerSubmit=' + diag.composerSubmit +
 ' / formSubmit=' + diag.formSubmit + '\n' +
 'payload=' + yesNo(diag.payloadChanged) + '\n' +
 'mutation=' + yesNo(diag.mutationSeen) + '\n' +
 'attachment=' + yesNo(diag.attachmentChanged) + '\n' +
 'becameReady=' + yesNo(diag.sendBecameReady) + '\n' +
 'busy=' + yesNo(diag.busy)
 );
}

const CHATGPT_ATTACHMENT_REMOVE_SELECTOR =
  'button[aria-label^="Remove file"], ' +
  'button[aria-label*="Remove file"], ' +
  'button[aria-label^="파일 제거"], ' +
  'button[aria-label*="파일 제거"]';

const CHATGPT_ATTACHMENT_TILE_SELECTOR =
  '[class*="file-tile"], ' +
  '[data-testid*="file-tile"], ' +
  '[data-testid*="attachment"]';

function chatgpt_getAttachmentState(input) {
  const form =
    chatgpt_getComposerForm(input);

  if (!form) {
    return {
      count: 0,
      busy: false
    };
  }

  const removeButtons =
    Array.from(
      form.querySelectorAll(
        CHATGPT_ATTACHMENT_REMOVE_SELECTOR
      )
    ).filter(chatgpt_isVisible);

  const fileTiles =
    Array.from(
      form.querySelectorAll(
        CHATGPT_ATTACHMENT_TILE_SELECTOR
      )
    ).filter(function(tile) {
      if (!chatgpt_isVisible(tile)) {
        return false;
      }

      if (
        tile.closest(
          'button[data-testid="composer-plus-btn"]'
        )
      ) {
        return false;
      }

      return true;
    });

  const busyIndicators =
    Array.from(
      form.querySelectorAll(
        '[role="progressbar"], ' +
        'progress, ' +
        '[aria-busy="true"]'
      )
    ).filter(chatgpt_isVisible);

  return {
    count:
      Math.max(
        removeButtons.length,
        fileTiles.length
      ),
    busy:
      busyIndicators.length > 0
  };
}

function chatgpt_normalizeComposerText(text) {
 return normalizeBridgeText(text)
 .replace(/\u00a0/g, ' ')
 .replace(/\u200b/g, '')
 .replace(/[ \t]+\n/g, '\n')
 .replace(/\n+$/g, '');
}

function chatgpt_composerMatches(input, expectedText) {
 if (!input || !input.isConnected) {
 return false;
 }

 const currentText =
 chatgpt_normalizeComposerText(
 getContentEditablePlainText(input)
 );

 return (
 currentText.length === expectedText.length &&
 currentText === expectedText
 );
}

function chatgpt_pasteOnce(
 input,
 expectedText
) {
 if (!input || !input.isConnected) {
 return false;
 }

 input.focus();

 document.execCommand(
 'selectAll',
 false,
 null
 );

 return dispatchPasteText(
 input,
 expectedText
 );
}

function chatgpt_pasteAutoReturnOnce(
 input,
 expectedText,
 directGuard54,
 trace
) {
 if (!input || !input.isConnected) {
 return false;
 }

 try {
 input.focus({ preventScroll: true });
 } catch (error) {
 input.focus();
 }

 const blocked54=()=>directGuard54&&(!directGuard54()||ctbAutoReturnText(input)||String(input.value||''));
 if(blocked54())return false;
 const doc = input.ownerDocument || document;
 const view = doc.defaultView || window;
 const selection = view.getSelection();

 if (!selection) {
 return false;
 }

 const range = doc.createRange();
 range.selectNodeContents(input);
 selection.removeAllRanges();
 selection.addRange(range);

 if (
   !input.isConnected ||
   chatgpt_getInputEl()!==input
 ) {
   ctbDiagEvent('draft','prepaste_blocked');
   return false;
 }

 const finalAttachment=chatgpt_getAttachmentState(input);

 if (
   blocked54() || finalAttachment.count ||
   finalAttachment.busy ||
   chatgpt_isStreaming()
 ) {
   ctbDiagEvent('draft','prepaste_blocked');
   return false;
 }

 return dispatchPasteText(
 input,
 expectedText,
 trace
 );
}

function chatgpt_getComparableText(
 text
) {
 return normalizeBridgeText(text)
 .replace(/\u00a0/g, ' ')
 .replace(/\u200b/g, '')
 .replace(/\s+/g, ' ')
 .trim();
}

function chatgpt_getTransferAnchors(
 expectedText
) {
 const comparable =
 chatgpt_getComparableText(
 expectedText
 );

 const anchorSize =
 Math.min(
 96,
 comparable.length
 );

 const middleStart =
 Math.max(
 0,
 Math.floor(
 (
 comparable.length -
 anchorSize
 ) / 2
 )
 );

 return {
 comparable: comparable,
 start:
 comparable.slice(
 0,
 anchorSize
 ),
 middle:
 comparable.slice(
 middleStart,
 middleStart +
 anchorSize
 ),
 end:
 comparable.slice(
 -anchorSize
 )
 };
}

function chatgpt_composerLooksComplete(
 input,
 anchors
) {
 if (
 !input ||
 !input.isConnected ||
 !anchors ||
 !anchors.comparable
 ) {
 return false;
 }

 const rawText =
 getContentEditablePlainText(
 input
 );

 const comparable =
 chatgpt_getComparableText(
 rawText
 );

 const minimumLength =
 Math.floor(
 anchors.comparable.length *
 0.92
 );

 if (
 comparable.length <
 minimumLength
 ) {
 return false;
 }

 return (
 comparable.startsWith(
 anchors.start
 ) &&
 comparable.includes(
 anchors.middle
 ) &&
 comparable.endsWith(
 anchors.end
 )
 );
}

function chatgpt_getAutoReturnPayloadMode(
 currentText,
 expectedText,
 attachmentState,
 initialAttachmentCount
) {
 if (
 initialAttachmentCount !== 0 ||
 !expectedText ||
 !attachmentState ||
 attachmentState.busy
 ) {
 return '';
 }

 if (attachmentState.count > initialAttachmentCount) {
 return currentText === '' ? 'attachment' : '';
 }

 if (
 attachmentState.count === initialAttachmentCount &&
 currentText === expectedText
 ) {
 return 'inline';
 }

 return '';
}

function chatgpt_waitForReadyAndSend(
 expectedText,
 timeoutMs,
 changeTracker,
 expectedConversationUrl,
 requireExactText
) {
 return new Promise(function(resolve) {
 const anchors =
 chatgpt_getTransferAnchors(
 expectedText
 );

 const tracker =
 changeTracker || {};

 const initialAttachmentCount =
 Number.isFinite(Number(tracker.attachmentCount))
 ? Number(tracker.attachmentCount)
 : 0;

 const baselineText =
 String(tracker.text || '');

 const baselineSendReady =
 tracker.sendReady === true;

 let finished = false;
 let scopeObserver = null;
 let inputObserver = null;
 let timer = null;
 let observedScope = null;
 let observedInput = null;
 let checkQueued = false;
 let stableSince = 0;
 let stableMutationVersion = -1;
 let stableTimer = null;
 let pollTimer = null;
 let stableExactPayload = null;
 const diagnosticState = {
 payloadChanged: false,
 mutationSeen: false,
 attachmentChanged: false,
 sendBecameReady: false,
 busy: false
 };

 const markMutation = function() {
 tracker.mutationSeen = true;
 tracker.mutationVersion =
 Number(tracker.mutationVersion || 0) + 1;
 requestCheck();
 };

 const cleanup = function() {
 if (scopeObserver) {
 scopeObserver.disconnect();
 }

 if (inputObserver) {
 inputObserver.disconnect();
 }

 if (timer) {
 clearTimeout(timer);
 }

 if (stableTimer) {
 clearTimeout(stableTimer);
 }

 if (pollTimer !== null) {
 clearInterval(pollTimer);
 pollTimer = null;
 }

 if (tracker.observer) {
 tracker.observer.disconnect();
 }

 tracker.onMutation = null;
 };

 const finish = function(result) {
 if (finished) {
 return;
 }

 finished = true;
 cleanup();
 resolve(result);
 };

 const requestCheck = function() {
 if (
 finished ||
 checkQueued
 ) {
 return;
 }

 checkQueued = true;

 queueMicrotask(function() {
 checkQueued = false;
 check();
 });
 };

 const scheduleStableCheck = function(delay) {
 if (stableTimer) {
 clearTimeout(stableTimer);
 }

 stableTimer = setTimeout(
 requestCheck,
 delay
 );
 };

 const observeScope = function(scope) {
 if (
 !scope ||
 !scope.isConnected ||
 scope === observedScope
 ) {
 return;
 }

 if (scopeObserver) {
 scopeObserver.disconnect();
 }

 observedScope = scope;

 scopeObserver.observe(
 observedScope,
 {
 subtree: true,
 childList: true,
 characterData: true,
 attributes: true,
 attributeFilter: [
 'disabled',
 'aria-disabled',
 'aria-busy',
 'data-state',
 'class'
 ]
 }
 );
 };

 const observeInput = function(input) {
 if (
 !input ||
 !input.isConnected ||
 input === observedInput
 ) {
 return;
 }

 if (inputObserver) {
 inputObserver.disconnect();
 }

 observedInput = input;

 inputObserver.observe(
 observedInput,
 {
 subtree: true,
 childList: true,
 characterData: true
 }
 );
 };

 const check = function() {
 if (finished) {
 return;
 }

 if (
 requireExactText === true &&
 expectedConversationUrl &&
 normalizeAutoReturnConversationUrl(location.href) !==
 expectedConversationUrl
 ) {
 finish({
 ok: false,
 sent: false,
 phase: 'gpt_target_failed',
 error: '자동전송 도중 원본 ChatGPT 대화가 변경됨'
 });
 return;
 }

 const input =
 chatgpt_getInputEl();

 if (!input) {
 if (requireExactText === true) {
 stableSince = 0;
 stableMutationVersion = -1;
 stableExactPayload = null;
 }
 return;
 }

 observeInput(input);

 observeScope(
 chatgpt_getComposerObserverScope(
 input
 )
 );

 const attachmentState =
 chatgpt_getAttachmentState(
 input
 );

 const currentText =
 String(
 chatgpt_normalizeComposerText(
 requireExactText === true ? ctbAutoReturnText(input) : getContentEditablePlainText(input)
 ) || ''
 );

 const button =
 chatgpt_findSendButton(
 input,
 chatgpt_getComposerForm(input),
 true
 );

 const sendButtonReady =
 chatgpt_isSendButtonReady(button);

 const payloadChanged =
 currentText !== baselineText ||
 attachmentState.count >
 initialAttachmentCount ||
 tracker.mutationSeen === true ||
 (
 !baselineSendReady &&
 sendButtonReady
 );

 diagnosticState.payloadChanged =
 payloadChanged;
 diagnosticState.mutationSeen =
 tracker.mutationSeen === true;
 diagnosticState.attachmentChanged =
 attachmentState.count >
 initialAttachmentCount;
 diagnosticState.sendBecameReady =
 !baselineSendReady &&
 sendButtonReady;
 diagnosticState.busy =
 attachmentState.busy;

 const exactPayloadMode =
 requireExactText === true
 ? chatgpt_getAutoReturnPayloadMode(
 currentText,
 expectedText,
 attachmentState,
 initialAttachmentCount
 )
 : '';

 const ready =
 payloadChanged &&
 sendButtonReady &&
 !attachmentState.busy &&
 (
 requireExactText !== true ||
 exactPayloadMode !== ''
 );

 if (!ready) {
 stableSince = 0;
 stableMutationVersion = -1;
 stableExactPayload = null;

 if (stableTimer) {
 clearTimeout(stableTimer);
 stableTimer = null;
 }

 return;
 }

 const mutationVersion =
 Number(tracker.mutationVersion || 0);

 const exactPayloadChanged =
 requireExactText === true &&
 (
 !stableExactPayload ||
 stableExactPayload.input !== input ||
 stableExactPayload.button !== button ||
 stableExactPayload.mode !== exactPayloadMode ||
 stableExactPayload.count !== attachmentState.count
 );

 if (
 stableSince === 0 ||
 (
 stableMutationVersion !== mutationVersion &&
 exactPayloadMode !== 'attachment'
 ) ||
 exactPayloadChanged
 ) {
 stableSince = Date.now();
 stableMutationVersion = mutationVersion;

 if (requireExactText === true) {
 stableExactPayload = {
 input: input,
 button: button,
 mode: exactPayloadMode,
 count: attachmentState.count
 };
 }

 scheduleStableCheck(500);
 return;
 }

 const stableElapsed =
 Date.now() - stableSince;

 if (stableElapsed < 500) {
 scheduleStableCheck(500 - stableElapsed);
 return;
 }

 const latestInput =
 chatgpt_getInputEl();

 if (
 requireExactText === true &&
 (
 !latestInput ||
 latestInput !== input
 )
 ) {
 stableSince = 0;
 stableMutationVersion = -1;
 stableExactPayload = null;
 return;
 }

 const latestComposerRoot =
 chatgpt_getComposerForm(
 latestInput
 );

 const latestButton =
 chatgpt_findSendButton(
 latestInput,
 latestComposerRoot,
 true
 );

 const latestAttachmentState =
 chatgpt_getAttachmentState(latestInput);

 if (
 !chatgpt_isSendButtonReady(latestButton) ||
 latestAttachmentState.busy
 ) {
 stableSince = 0;
 stableMutationVersion = -1;
 return;
 }

 if (requireExactText === true) {
 const latestText =
 chatgpt_normalizeComposerText(
 ctbAutoReturnText(latestInput)
 );

 const latestMode =
 chatgpt_getAutoReturnPayloadMode(
 latestText,
 expectedText,
 latestAttachmentState,
 initialAttachmentCount
 );

 if (
 !latestMode ||
 latestMode !== exactPayloadMode ||
 latestButton !== button ||
 latestAttachmentState.count !== attachmentState.count
 ) {
 stableSince = 0;
 stableMutationVersion = -1;
 stableExactPayload = null;
 return;
 }
 }

 if (
 expectedConversationUrl &&
 normalizeAutoReturnConversationUrl(location.href) !==
 expectedConversationUrl
 ) {
 finish({
 ok: false,
 error: '자동전송 도중 원본 ChatGPT 대화가 변경됨'
 });

 return;
 }

 if (
 requireExactText === true &&
 exactPayloadMode === 'inline'
 ) {
 try {
 const snapshot = ctbGetGptUserTurnSnapshot();

 if (snapshot?.last?.key) {
 const context =
 chatgpt_getLatestAssistantContext();

 snapshot.assistantAnchor =
 context?.message ||
 context?.assistant ||
 context?.turn ||
 null;

 tracker.confirmationBaseline = snapshot;
 tracker.inlineVerifiedAtClick = true;
 }
 } catch {}
 }

 finished = true;
 cleanup();

 const clickOnce44=()=>{
 try {
 latestButton.click();
 } catch (error) {
 resolve({
 ok: false,
 sent: false,
 sendAttempted: true,
 uncertain: true,
 phase: 'gpt_send_unconfirmed',
 error: 'GPT 전송 버튼 처리 결과 불명확 · 자동 재전송 차단'
 });
 return;
 }

 resolve({
 ok: true,
 pasted: true,
 sent: true,
 transferMode:
 latestAttachmentState.count >
 initialAttachmentCount
 ? 'attachment'
 : 'inline'
 });
 };
 clickOnce44();
 };

 scopeObserver =
 new MutationObserver(
 markMutation
 );

 inputObserver =
 new MutationObserver(
 markMutation
 );

 tracker.onMutation =
 requestCheck;

 const initialInput =
 chatgpt_getInputEl();

 if (initialInput) {
 observeInput(initialInput);

 observeScope(
 chatgpt_getComposerObserverScope(
 initialInput
 )
 );
 }

 timer = setTimeout(function() {
 const timeoutInput =
 chatgpt_getInputEl();

 const composerRoot =
 chatgpt_getComposerForm(
 timeoutInput
 );

 const timeoutAttachmentState =
 chatgpt_getAttachmentState(
 timeoutInput
 );

 const timeoutSendReady =
 chatgpt_isSendButtonReady(
 chatgpt_findSendButton(
 timeoutInput,
 composerRoot,
 true
 )
 );

 const timeoutText =
 timeoutInput
 ? String(
 chatgpt_normalizeComposerText(
 getContentEditablePlainText(
 timeoutInput
 )
 ) || ''
 )
 : '';

 diagnosticState.payloadChanged =
 timeoutText !== baselineText ||
 timeoutAttachmentState.count >
 initialAttachmentCount ||
 tracker.mutationSeen === true ||
 (
 !baselineSendReady &&
 timeoutSendReady
 );
 diagnosticState.mutationSeen =
 tracker.mutationSeen === true;
 diagnosticState.attachmentChanged =
 timeoutAttachmentState.count >
 initialAttachmentCount;
 diagnosticState.sendBecameReady =
 !baselineSendReady &&
 timeoutSendReady;
 diagnosticState.busy =
 timeoutAttachmentState.busy;

 const diag =
 chatgpt_collectSendDiagnostics(
 timeoutInput,
 composerRoot,
 diagnosticState
 );

 const exactDiagnostic =
 requireExactText === true
 ? '\nattachmentCount=' +
 timeoutAttachmentState.count +
 '\nexactPayload=' +
 (
 chatgpt_getAutoReturnPayloadMode(
 timeoutText,
 expectedText,
 timeoutAttachmentState,
 initialAttachmentCount
 ) || 'not_ready'
 )
 : '';

 finish({
 ok: false,
 error:
 chatgpt_formatSendDiagnostics(
 diag
 ) +
 exactDiagnostic
 });
 }, timeoutMs);

 if (requireExactText === true) {
 pollTimer = setInterval(requestCheck, 250);
 }

 requestCheck();
 });
}

// The input deadline stops when the report is present. Button readiness
// has its own budget. Verification and the sole click stay on the same tab.
async function chatgpt_sendDirect63(input,text,options) {
 const guard=options.guard44,trace=options.trace75;
 const blocked=code=>({ok:false,sent:false,code});
 const start=Date.now(),inputEnd=Math.min(options.until63,start+120000);
 trace?.record('BEFORE_PASTE');
 if(!guard()||!chatgpt_pasteAutoReturnOnce(input,text,guard,trace))return blocked('PASTE_BLOCKED');
 trace?.record('PASTED');
 options.pasted63();
 const fallbackAt=Date.now()+1200;
 const ready=()=>chatgpt_findSendButton(input,chatgpt_getComposerForm(input),true);
 const compact=s=>s.replace(/\s/g,'');
 const original=compact(text);
 const matches=()=>compact(ctbAutoReturnText(input))===original;
 const pause=()=>new Promise(resolve=>setTimeout(resolve,150));
 let inserted=false,seen=false;
 for(;;){
   if(Date.now()>=inputEnd)return blocked(seen?'INSERT_MISMATCH':inserted?'INSERT_EMPTY':'PASTE_EMPTY');
   if(!guard())return blocked('GUARD_HOLD');
   if(options.notice63()){await pause();continue}
   const value=ctbAutoReturnText(input);
   trace?.sample(value.trim().length,false);
   if(value.trim()){
     seen=true;
     if(compact(value)===original)break;
   }
   if(!seen&&!inserted&&Date.now()>=fallbackAt&&options.insert78&&input.isContentEditable){
     input.focus({preventScroll:true});
     const doc=input.ownerDocument;
     if(!guard()||ctbAutoReturnText(input)||doc.activeElement!==input)return blocked('INPUT_CHANGED');
     trace?.insert();inserted=true;
     try{
       options.insert78(()=>{
         // Let ProseMirror read all paragraphs in one mutation. Text nodes
         // preserve code, whitespace and literal markup without parsing HTML.
         const fragment=doc.createDocumentFragment();
         for(const line of text.split(/\r\n?|\n/)){
           const p=doc.createElement('p');
           p.textContent=line;
           fragment.appendChild(p);
         }
         input.replaceChildren(fragment);
         input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
       });
     }catch{return blocked('INSERT_ERROR')}
   }
   await pause();
 }
 const received=Date.now();
 if(received>=inputEnd)return blocked('INPUT_TIMEOUT');
 const buttonEnd=Math.min(options.until63,received+60000);
 let checks=0;
 trace?.inputDone(received-start);
 while(Date.now()<buttonEnd){
   if(!guard())return blocked('GUARD_HOLD');
   if(options.notice63()){await pause();continue}
   // Large pastes can briefly enable the button before the editor commits.
   if(!ready()||(text.length>=4000&&Date.now()-received<1500)){await pause();continue}
   trace?.buttonReady(Date.now()-received);
   trace?.record('VERIFY');
   // Verification is read-only. Retry it before the sole click, never the click.
   const result=await Promise.race([options.verifyTab44(),new Promise(resolve=>setTimeout(()=>resolve('VERIFY_TIMEOUT'),3500))]).catch(()=>'VERIFY_ERROR');
   checks++;trace?.verified(result,checks);
   if(result!=='OK'){
     if(!guard()||!matches())return blocked('INPUT_CHANGED');
     if(checks>=5)return blocked(result);
     await pause();continue;
   }
   if(!guard()||!matches())return blocked('INPUT_CHANGED');
   const button=ready();
   if(!button){await pause();continue}
   options.beforeClick82?.();
   try{button.click()}catch{return blocked('CLICK_ERROR')}
   trace?.clicked();
   return {ok:true,pasted:true,sent:true,sendAttempted:true,transferMode:'inline'};
 }
 trace?.buttonTimeout(Date.now()-received);
 return blocked('BUTTON_NOT_READY');
}

async function chatgpt_pasteInput(
 text,
 autoSend,
 expectedConversationUrl,
 transferOptions
) {
 if (direct44.blocked() && !transferOptions?.guard44) return {ok:false,error:'VM 직접 자동화 사용 중'};
 if (chatgpt_pasteInput.__busy) {
 return {
 ok: false,
 error:
 'ChatGPT 전송이 이미 진행 중이에요.'
 };
 }

 chatgpt_pasteInput.__busy = true;

 let releaseConfirmationGuard = () => {};

 try {
 const options = transferOptions || {};
 const autoReturnInput =
 options.autoReturn === true;
 const input =
 chatgpt_getInputEl();

 if (!input) {
 return {
 ok: false,
 error:
 'ChatGPT 입력창을 찾을 수 없어요.'
 };
 }

 const expectedText =
 chatgpt_normalizeComposerText(
 text
 );

 if (!expectedText) {
 return {
 ok: false,
 error:
 '전송할 내용이 없어요.'
 };
 }

 if (options.guard44) {
   return await chatgpt_sendDirect63(input,expectedText,options);
 }
 const attachmentStateBefore =
 chatgpt_getAttachmentState(
 input
 );

 const sendButtonBefore =
 chatgpt_findSendButton(
 input,
 chatgpt_getComposerForm(input)
 );

 const changeTracker = {
 text:
 chatgpt_normalizeComposerText(
 autoReturnInput ? ctbAutoReturnText(input) : getContentEditablePlainText(input)
 ),
 attachmentCount:
 attachmentStateBefore.count,
 sendReady:
 chatgpt_isSendButtonReady(
 sendButtonBefore
 ),
 mutationSeen: false,
 mutationVersion: 0,
 onMutation: null,
 observer: null
 };

 if (autoSend) {
 const composerRoot =
 chatgpt_getComposerForm(input);

 if (composerRoot) {
 changeTracker.observer =
 new MutationObserver(function() {
 changeTracker.mutationSeen = true;
 changeTracker.mutationVersion += 1;

 if (changeTracker.onMutation) {
 changeTracker.onMutation();
 }
 });

 changeTracker.observer.observe(
 composerRoot,
 {
 childList: true,
 subtree: true,
 characterData: true,
 attributes: true,
 attributeFilter: [
 'disabled',
 'aria-disabled',
 'data-state',
 'class'
 ]
 }
 );
 }
 }

 const confirmationBaseline =
 autoReturnInput && autoSend
 ? ctbGetGptUserTurnSnapshot()
 : null;

 if (confirmationBaseline) {
  const context =
  chatgpt_getLatestAssistantContext();

  confirmationBaseline.assistantAnchor =
  context?.message ||
  context?.assistant ||
  context?.turn ||
  null;
 }

 const pasted = autoReturnInput
 ? chatgpt_pasteAutoReturnOnce(
 input,
 expectedText
 )
 : chatgpt_pasteOnce(
 input,
 expectedText
 );

 if (!pasted) {
 if (changeTracker.observer) {
 changeTracker.observer.disconnect();
 }

 return {
 ok: false,
 error:
 'ChatGPT 입력창에 붙여넣지 못했어요.'
 };
 }

 if (!autoSend) {
 return {
 ok: true,
 pasted: true,
 sent: false
 };
 }

 if (autoReturnInput) {
 const markIntervention = event => {
 if (
 event.isTrusted &&
 changeTracker.inlineVerifiedAtClick
 ) {
 changeTracker.confirmationIntervened = true;
 }
 };

 const events = [
 'beforeinput','paste','drop','click'
 ];

 for (const type of events) {
 document.addEventListener(
 type,markIntervention,true
 );
 }

 releaseConfirmationGuard = () => {
 for (const type of events) {
 document.removeEventListener(
 type,markIntervention,true
 );
 }
 };
 }

 const result =
 await chatgpt_waitForReadyAndSend(
 expectedText,
 autoReturnInput ? 45000 : 20000,
 changeTracker,
 expectedConversationUrl,
 autoReturnInput
 );

 if (
 autoReturnInput &&
 result?.ok === true &&
 result?.sent === true
 ) {
 let confirmed = false;
 let recoveryUserKey = '';
 let gptAliases = [];

 try {
 confirmed =
 await ctbConfirmGptAutoReturnSend(
 changeTracker.confirmationBaseline ||
 confirmationBaseline,
 expectedText,
 expectedConversationUrl,
 result.transferMode,
 function(posted) {
 gptAliases = Array.isArray(posted?.aliases)
   ? posted.aliases.filter(x =>
       typeof x === 'string' && x.length > 0 &&
       x.length <= 256
     ).slice(0,8)
   : [];
 recoveryUserKey =
 typeof posted?.key === 'string'
 ? posted.key
 : '';
 },
 () =>
 changeTracker.inlineVerifiedAtClick === true &&
 !changeTracker.confirmationIntervened
 );
 } catch (error) {
 confirmed = false;
 ctbDiagEvent('confirmation','exception');
 }

 if (!confirmed) {
 return {
 ok: false,
 pasted: true,
 sent: false,
 sendAttempted: true,
 uncertain: true,
 phase: 'gpt_send_unconfirmed',
 error: 'GPT 전송 버튼 클릭 후 신규 메시지를 확인하지 못했습니다. 자동 재전송 차단'
 };
 }

 let gptDigest = '';
 if (result.transferMode === 'inline' && expectedText) {
   try {
     gptDigest = await ctbPendingDigest(
       chatgpt_normalizeComposerText(expectedText)
     );
   } catch {}
 }
 return {
 ...result,
 sendAttempted: true,
 confirmation: 'new_user_message_observed',
 gptProof: {aliases:gptAliases,digest:gptDigest},
 recoveryUserKey: recoveryUserKey
 };
 }

 return result;
 } finally {
 releaseConfirmationGuard();
 chatgpt_pasteInput.__busy =
 false;
 }
}

// ────────────────────────────────────────
// Gemini
// ────────────────────────────────────────
function gemini_getResponse() {
  const selectors = [
    'model-response .response-content',
    '.model-response-text',
    'message-content',
    '.response-container-scrollable'
  ];
  for (const sel of selectors) {
    const els = document.querySelectorAll(sel);
    if (!els.length) continue;
    const last = els[els.length - 1];
    const code = last.querySelectorAll('pre');
    if (copyMode === 'code' && code.length) return code[code.length - 1].innerText?.trim() || null;
    return last.innerText?.trim() || null;
  }
  return null;
}

function gemini_isStreaming() {
  return !!document.querySelector('.loading-indicator, [aria-label="Stop generating"], .progress-container');
}

async function gemini_pasteInput(text, autoSend) {
  const input = document.querySelector('rich-textarea div[contenteditable="true"]') ||
                document.querySelector('.ql-editor') ||
                document.querySelector('div[contenteditable="true"]');
  if (!input) return { ok: false, error: '입력창을 찾을 수 없어요.' };
  setInput(input, text);
  if (!autoSend) return { ok: true };
  await sleep(400);
  const btn = document.querySelector('button[aria-label="Send message"], button.send-button');
  if (!btn || btn.disabled) return { ok: false, error: '전송 버튼을 찾을 수 없어요.' };
  btn.click();
  return { ok: true };
}

function gemini_getInputEl() {
  return document.querySelector('rich-textarea div[contenteditable="true"]') ||
         document.querySelector('div[contenteditable="true"]');
}

// ────────────────────────────────────────
// Telegram
// ────────────────────────────────────────
const telegramAnswerBatchCache = {
 chatKey: '',
 boundaryKey: '',
 boundaryOrder: null,
 messages: [],
 messageIndexByKey: new Map(),
 nextSequence: 1,
 root: null,
 observer: null,
 ensureTimer: null,
 captureQueued: false
};

function telegram_cacheIsOutgoingBubble(
 bubble
) {
 if (!bubble) {
 return false;
 }

 if (
 typeof telegram_isOutgoingBubble ===
 'function'
 ) {
 return telegram_isOutgoingBubble(
 bubble
 );
 }

 return (
 bubble.classList.contains('is-out') ||
 !!bubble.closest('.is-out')
 );
}

function telegram_cacheIsVisibleBubble(
 bubble
) {
 if (
 !bubble ||
 !bubble.isConnected
 ) {
 return false;
 }

 const style =
 window.getComputedStyle(bubble);

 if (
 style.display === 'none' ||
 style.visibility === 'hidden'
 ) {
 return false;
 }

 return (
 bubble.getClientRects().length > 0
 );
}

function telegram_cacheBubbleText(
 bubble
) {
 if (!bubble) {
 return '';
 }

 const rawText =
 typeof bubble.innerText === 'string'
 ? bubble.innerText
 : bubble.textContent || '';

 return normalizeBridgeText(rawText)
 .replace(/\u00a0/g, ' ')
 .replace(/\u200b/g, '')
 .trim();
}

function telegram_cacheHashText(
 text
) {
 let hash = 2166136261;

 for (
 let index = 0;
 index < text.length;
 index += 1
 ) {
 hash ^= text.charCodeAt(index);

 hash = Math.imul(
 hash,
 16777619
 );
 }

 return (
 hash >>> 0
 ).toString(36);
}

function telegram_cacheNumericOrder(
 value
) {
 if (
 value === null ||
 typeof value === 'undefined'
 ) {
 return null;
 }

 const matches =
 String(value).match(/\d+/g);

 if (!matches || !matches.length) {
 return null;
 }

 const numericValue =
 Number(
 matches[matches.length - 1]
 );

 return Number.isSafeInteger(
 numericValue
 )
 ? numericValue
 : null;
}

function telegram_cacheTimeInfo(
 bubble
) {
 if (!bubble) {
 return {
 raw: '',
 order: null
 };
 }

 const timeElement =
 bubble.querySelector(
 'time, [data-timestamp], .time'
 );

 if (!timeElement) {
 return {
 raw: '',
 order: null
 };
 }

 const raw =
 timeElement.getAttribute(
 'datetime'
 ) ||
 timeElement.getAttribute(
 'data-timestamp'
 ) ||
 timeElement.textContent ||
 '';

 let order =
 telegram_cacheNumericOrder(raw);

 if (order === null) {
 const parsed = Date.parse(raw);

 if (Number.isFinite(parsed)) {
 order = parsed;
 }
 }

 return {
 raw: String(raw).trim(),
 order: order
 };
}

function telegram_cacheBubbleDescriptor(
 bubble,
 direction
) {
 if (!bubble) {
 return {
 key: '',
 order: null,
 text: ''
 };
 }

 const attributeNames = [
 'data-mid',
 'data-message-id',
 'data-msg-id',
 'data-id'
 ];

 const text =telegram_cacheBubbleText(
 bubble
 );

 for (const name of attributeNames) {
 const value =
 bubble.getAttribute(name);

 if (!value) {
 continue;
 }

 return {
 key:
 direction +
 ':' +
 name +
 ':' +
 value,
 order:
 telegram_cacheNumericOrder(
 value
 ),
 text: text
 };
 }

 if (bubble.id) {
 return {
 key:
 direction +
 ':id:' +
 bubble.id,
 order:
 telegram_cacheNumericOrder(
 bubble.id
 ),
 text: text
 };
 }

 const timeInfo =
 telegram_cacheTimeInfo(
 bubble
 );

 if (timeInfo.raw) {
 return {
 key:
 direction +
 ':time:' +
 timeInfo.raw +
 ':' +
 telegram_cacheHashText(
 text.slice(0, 96)
 ),
 order: timeInfo.order,
 text: text
 };
 }

 return {
 key:
 direction +
 ':text:' +
 telegram_cacheHashText(
 text.slice(0, 160)
 ),
 order: null,
 text: text
 };
}

function telegram_findMessageRoot() {
 const visibleBubbles =
 Array.from(
 document.querySelectorAll(
 '.bubble'
 )
 ).filter(
 telegram_cacheIsVisibleBubble
 );

 const anchorBubble =
 visibleBubbles[
 visibleBubbles.length - 1
 ] ||
 document.querySelector('.bubble');

 if (!anchorBubble) {
 return null;
 }

 return (
 anchorBubble.closest(
 '.bubbles-inner'
 ) ||
 anchorBubble.closest(
 '.bubbles'
 ) ||
 anchorBubble.parentElement ||
 null
 );
}

function telegram_cacheRootIsNearBottom(
 root
) {
 if (!root) {
 return false;
 }

 let scrollElement = root;

 while (
 scrollElement &&
 scrollElement !== document.body
 ) {
 if (
 scrollElement.scrollHeight >
 scrollElement.clientHeight + 40
 ) {
 break;
 }

 scrollElement =
 scrollElement.parentElement;
 }

 if (
 !scrollElement ||
 scrollElement === document.body
 ) {
 return true;
 }

 const remaining =
 scrollElement.scrollHeight -
 scrollElement.scrollTop -
 scrollElement.clientHeight;

 return remaining < 240;
}

function telegram_resetAnswerBatchCache(
 chatKey,
 boundaryDescriptor
) {
 telegramAnswerBatchCache.chatKey =
 chatKey || '';

 telegramAnswerBatchCache.boundaryKey =
 boundaryDescriptor
 ? boundaryDescriptor.key
 : '';

 telegramAnswerBatchCache.boundaryOrder =
 boundaryDescriptor
 ? boundaryDescriptor.order
 : null;

 telegramAnswerBatchCache.messages = [];

 telegramAnswerBatchCache
 .messageIndexByKey
 .clear();

 telegramAnswerBatchCache.nextSequence =
 1;
}

function telegram_shouldResetForBoundary(
 descriptor,
 lastOutgoingIndex,
 bubbleCount,
 root
) {
 if (
 !descriptor ||
 !descriptor.key
 ) {
 return false;
 }

 if (
 !telegramAnswerBatchCache
 .boundaryKey
 ) {
 return true;
 }

 if (
 descriptor.key ===
 telegramAnswerBatchCache
 .boundaryKey
 ) {
 return false;
 }

 const currentOrder =
 telegramAnswerBatchCache
 .boundaryOrder;

 if (
 typeof descriptor.order ===
 'number' &&
 typeof currentOrder ===
 'number'
 ) {
 return (
 descriptor.order >
 currentOrder
 );
 }

 const outgoingNearEnd =
 lastOutgoingIndex >=
 bubbleCount - 2;

 return (
 outgoingNearEnd &&
 telegram_cacheRootIsNearBottom(
 root
 )
 );
}

function telegram_rebuildMessageIndex() {
 telegramAnswerBatchCache
 .messageIndexByKey
 .clear();

 telegramAnswerBatchCache
 .messages
 .forEach(function(message, index) {
 telegramAnswerBatchCache
 .messageIndexByKey
 .set(
 message.key,
 index
 );
 });
}

function telegram_sortCachedMessages() {
 telegramAnswerBatchCache
 .messages
 .sort(function(a, b) {
 if (
 typeof a.order === 'number' &&
 typeof b.order === 'number' &&
 a.order !== b.order
 ) {
 return a.order -b.order;
 }

 return a.sequence - b.sequence;
 });

 telegram_rebuildMessageIndex();
}

function ctbCreateReportProbe(routeToken = '') {
  return {
    active: false,
    chatKey: '',
    jobId: '',
    jobConfirmed: false,
    beginSequence: '',
    beginSeen: false,
    readySequence: '',
    readySeen: false,
    routeToken: routeToken,
    status: 'idle',
    seen: new Map(),
    candidates: [],
    nextCandidateSequence: 1,
    foreignJobSeen: false,
    foreignReport: null,
    foreignDuringOwnReport: false
  };
}

const ctbReportProbe = ctbCreateReportProbe();

const ctbReportProbes = new Map();
let ctbReportJobListWasMulti = false;

function ctbRenderReportJobList() {
  if (SITE !== 'telegram') return;

  const container =
    document.getElementById('ctb-report-job-list');

  if (!container) return;

  const activeProbes = Array.from(
    ctbReportProbes.values()
  )
    .map(function(value) {
      return value?.probe || value;
    })
    .filter(function(probe) {
      return probe?.active === true;
    });

  if (activeProbes.length >= 2) {
    ctbReportJobListWasMulti = true;
  }

  if (activeProbes.length === 0) {
    ctbReportJobListWasMulti = false;
  }

  container.replaceChildren();

  if (
    !ctbReportJobListWasMulti ||
    activeProbes.length === 0
  ) {
    container.style.display = 'none';
    return;
  }

  const statusLabels = {
    waiting_job: 'Job 등록 대기',
    waiting_report: '결과 대기',
    collecting_report: '완료보고 수집 중',
    ready_detected: '완료보고 감지',
    ambiguous: '확인 필요',
    cancelled: '취소됨'
  };

  activeProbes.forEach(function(probe, index) {
    const row = document.createElement('div');
    row.className = 'ctb-report-job-row';

    const jobLabel = probe.jobId ||
      'Job 등록 대기 #' + (index + 1);

    const statusLabel =
      statusLabels[probe.status] ||
      '진행 중';

    row.textContent =
      jobLabel + ' · ' + statusLabel;

    container.appendChild(row);
  });

  container.style.display = 'block';
}

function ctbReadRunStage(text) {
  return String(text || '')
    .replace(/\r\n?/g,'\n')
    .replace(/\u200b/g,'')
    .replace(/^\ufeff/,'')
    .match(
      /^[ \t]*\/run[ \t]*\n[ \t\n]*(?:REQUEST_ID:[ \t]*[A-Za-z0-9-]+[ \t]*\n[ \t\n]*)?\[(\d+(?:-\d+){1,2})\]/
    )?.[1] || '';
}

function ctbReadJobStage(text) {
  const lines = String(text || '')
    .split(String.fromCharCode(10))
    .map(line => line.trim())
    .filter(Boolean);

  const indexes = lines.map((line,index) =>
    line.startsWith('Job:') &&
    /^J[0-9]{4,}-[0-9]{6}-[0-9]{2,}$/.test(
      line.slice(4).trimStart()
    ) ? index : -1
  ).filter(index => index >= 0);

  if (indexes.length !== 1) return '';

  const next = lines[indexes[0]+1] || '';
  let stage = '';

  if (next === 'RUN') {
    const header = lines[indexes[0]+2] || '';
    const end = header.indexOf(']');

    if (!header.startsWith('[') || end < 0) return '';

    const tail = header.slice(end+1);
    if (tail && tail === tail.trimStart()) return '';

    stage = header.slice(1,end);
  } else {
    const parts = next.split('·');

    if (
      parts.length !== 2 ||
      parts[0].trim() !== 'RUN' ||
      parts[0] === parts[0].trimEnd() ||
      parts[1] === parts[1].trimStart()
    ) return '';

    stage = parts[1].trim();
  }

  return /^[0-9]+(?:-[0-9]+){1,2}$/.test(stage)
    ? stage : '';
}

function ctbPendingJobNumericId(entry) {
  const match = String(entry?.key || '').match(
    /^(?:in|out):data-(?:mid|message-id|msg-id|id):([1-9]\d*)$/
  );

  if (!match) return null;

  const id = Number(match[1]);

  return Number.isSafeInteger(id) &&
    id === entry.order
      ? id : null;
}

function ctbPendingJobStorageKey(token) {
  return 'ctb_pending_job_v1_' + token;
}

function ctbReadLegacyPendingStage(token) {
  try {
    const anchor = JSON.parse(
      sessionStorage.getItem(
        ctbPendingJobStorageKey(token)
      ) || 'null'
    );

    if (
      anchor?.version !== 1 ||
      anchor.chatKey !== telegram_getCurrentChatKey()
    ) return '';

    const entries = telegram_getOutgoingBubbleEntries();

    const indexes = entries.map((entry, index) =>
      entry.key === anchor.key &&
      entry.order === anchor.order
        ? index : -1
    ).filter(index => index >= 0);

    if (indexes.length !== 1) return '';

    let nextId = null;
    let length = 0;
    const parts = [];

    for (
      let i = indexes[0];
      i >= 0 && parts.length < 200;
      i--
    ) {
      const entry = entries[i];
      const id = ctbPendingJobNumericId(entry);

      if (
        id === null ||
        (nextId !== null && id !== nextId - 1)
      ) break;

      nextId = id;
      length += entry.text.length;
      if (length > 250000) break;

      parts.unshift(entry.text);

      const matches = [
        parts.join(''),
        parts.join('\n')
      ].filter(text =>
        ctbChainIsRunInstruction(text)
      ).map(ctbReadRunStage).filter(Boolean);

      if (matches.length) {
        return new Set(matches).size === 1
          ? matches[0] : '';
      }
    }
  } catch {}

  return '';
}

function ctbTelegramHealth() {
  const root = telegram_findMessageRoot();
  const bubbles = root?.isConnected
    ? root.querySelectorAll('.bubble') : [];
  const last = bubbles[bubbles.length - 1];
  const lastOrder = last
    ? telegram_cacheBubbleDescriptor(
        last,
        telegram_cacheIsOutgoingBubble(last) ? 'out' : 'in'
      ).order : null;

  return {
    hidden:document.hidden,
    visibility:document.visibilityState,
    focused:document.hasFocus(),
    readyState:document.readyState,
    rootConnected:!!root?.isConnected,
    observerConnected:!!root &&
      telegramAnswerBatchCache.root === root &&
      !!telegramAnswerBatchCache.observer,
    bubbleCount:bubbles.length,
    lastOrder:Number.isSafeInteger(lastOrder) ? lastOrder : null,
    composerCount:document.querySelectorAll(
      'div.input-message-input[contenteditable="true"]'
    ).length,
    documentId:ctbTelegramRefreshDocumentId
  };
}

const CTB_PENDING_SEND_KEY = 'ctb_pending_send_checkpoint_v1';
const CTB_PENDING_SEND_MAX_AGE = 300000;

async function ctbPendingDigest(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest))
    .map(n => n.toString(16).padStart(2,'0')).join('');
}

function ctbReadPendingSendCheckpoint(token) {
  try {
    const p = JSON.parse(
      sessionStorage.getItem(CTB_PENDING_SEND_KEY) || 'null'
    );
    if (
      !p || p.version !== 1 || p.token !== token ||
      p.chatKey !== telegram_getCurrentChatKey() ||
      !/^[a-f0-9]{64}$/.test(p.digest || '') ||
      !ctbTraceStage(p.stage) ||
      ctbPendingJobNumericId(p.baseline) === null ||
      !p.baseline.key.startsWith('out:') ||
      !Number.isSafeInteger(p.length) ||
      p.length <= 0 || p.length > 250000 ||
      !Number.isFinite(p.savedAt) ||
      Date.now() < p.savedAt ||
      Date.now()-p.savedAt >= CTB_PENDING_SEND_MAX_AGE
    ) return null;
    return p;
  } catch {
    return null;
  }
}

function ctbClearPendingSendCheckpoint(token) {
  try {
    const p = JSON.parse(
      sessionStorage.getItem(CTB_PENDING_SEND_KEY) || 'null'
    );
    if (p?.token === token) {
      sessionStorage.removeItem(CTB_PENDING_SEND_KEY);
    }
  } catch {}
}

async function ctbSavePendingSendCheckpoint(probe,text,baseline) {
  try {
    const source = telegram_getExactComposerText(text);
    const stage = ctbReadRunStage(source);
    const boundary = {
      key:baseline?.lastKey,
      order:baseline?.lastOrder
    };

    ctbClearPendingSendCheckpoint(probe.routeToken);

    if (
      !probe.active || !stage ||
      stage !== probe.runStage ||
      !source || source.length > 250000 ||
      ctbPendingJobNumericId(boundary) === null
    ) return false;

    const digest = await ctbPendingDigest(source);

    if (
      !probe.active ||
      probe.chatKey !== telegram_getCurrentChatKey()
    ) return false;

    sessionStorage.setItem(
      CTB_PENDING_SEND_KEY,JSON.stringify({
        version:1,
        token:probe.routeToken,
        chatKey:probe.chatKey,
        stage,
        baseline:boundary,
        digest,
        length:source.length,
        savedAt:Date.now(),
        reloadedAt:0
      })
    );
    return true;
  } catch {
    return false;
  }
}

function ctbPendingRefreshEligible(route,p,now=Date.now()) {
  return !!(
    route?.status === 'awaiting_job' &&
    route.uncertainSendAt > 0 &&
    now-route.uncertainSendAt >= 30000 &&
    p && p.token === route.token &&
    p.stage === route.runStage &&
    !p.reloadedAt
  );
}

async function ctbRestorePendingSendAnchor(token) {
  const p = ctbReadPendingSendCheckpoint(token);

  if (
    !p ||
    Array.from(ctbReportProbes.values())
      .some(probe => probe.active)
  ) return false;

  const entries = telegram_getOutgoingBubbleEntries();
  const indexes = entries.map((e,i) =>
    e.key === p.baseline.key &&
    e.order === p.baseline.order ? i : -1
  ).filter(i => i >= 0);

  if (indexes.length !== 1) return false;

  const newer = entries.slice(indexes[0]+1);
  if (!newer.length || newer.length > 200) return false;

  const parts = newer.map(e => e.text);
  if (parts.reduce((n,t) => n+t.length,0) > 250000) {
    return false;
  }

  for (const separator of ['', '\n']) {
    const candidate = telegram_getExactComposerText(
      parts.join(separator)
    );

    if (
      candidate.length !== p.length ||
      await ctbPendingDigest(candidate) !== p.digest
    ) continue;

    const latest = ctbReadPendingSendCheckpoint(token);
    if (
      !latest || latest.digest !== p.digest ||
      latest.savedAt !== p.savedAt ||
      Array.from(ctbReportProbes.values())
        .some(probe => probe.active)
    ) return false;

    const saved = ctbPersistPendingJobAnchor({
      routeToken:token,
      active:true,
      jobConfirmed:false,
      chatKey:p.chatKey,
      runStage:p.stage
    },candidate,{
      lastKey:p.baseline.key
    });

    if (saved) {
      ctbTrace('pending_send_anchor_restored',{
        stage:p.stage,
        afterReload:!!p.reloadedAt
      });
    }
    return saved;
  }

  return false;
}

function ctbPersistPendingJobAnchor(
  probe,expectedText,baseline
) {
  if (
    !probe?.routeToken ||
    !probe.active ||
    probe.jobConfirmed ||
    probe.chatKey !== telegram_getCurrentChatKey()
  ) {
    return false;
  }

  const trace = (reason,detail={}) => {
    if (probe.pendingAnchorDiagnostic !== reason) {
      probe.pendingAnchorDiagnostic = reason;
      ctbTrace('pending_job_anchor', {
        reason,
        stage:ctbTraceStage(probe.runStage),
        baselineOrder:baseline?.lastOrder ?? null,
        ...detail,
        health:ctbTelegramHealth()
      });
    }
    return false;
  };

  if (!baseline?.lastKey) {
    return trace('baseline_missing');
  }

  const entries = telegram_getOutgoingBubbleEntries();

  const indexes = entries
    .map((entry,index) =>
      entry.key === baseline.lastKey ? index : -1
    )
    .filter(index => index >= 0);

  if (indexes.length !== 1) {
    return trace('baseline_not_unique');
  }

  const previous = entries[indexes[0]];
  const newer = entries.slice(indexes[0]+1);

  let lastId = ctbPendingJobNumericId(previous);

  if (lastId === null || !newer.length) {
    return trace('outgoing_not_ready',{
      previousNumeric: lastId !== null,
      newerCount:newer.length,
      outgoingCount:entries.length
    });
  }

  let allEntries = null;

  for (let i=0;i<newer.length;i++) {
    const id = ctbPendingJobNumericId(newer[i]);

    if (id === null || id <= lastId) {
      return trace('outgoing_order_invalid');
    }

    if (i > 0 && id !== lastId+1) {
      const gap = id-lastId-1;

      if (gap > 200) {
        return trace('split_gap_unverified');
      }

      if (!allEntries) {
        allEntries = ctbReadTelegramRecoveryEntries();
      }

      const between = allEntries.filter(entry =>
        entry.order > lastId && entry.order < id
      );

      if (
        between.length !== gap ||
        !between.every((entry,index) => {
          if (
            ctbPendingJobNumericId(entry) !== lastId+index+1 ||
            !entry.key.startsWith('in:') ||
            entry.outgoing !== false
          ) return false;

          const firstLine = normalizeBridgeText(entry.text)
            .split('\n')
            .map(line => line.trim())
            .find(Boolean);

          return firstLine ===
            '지침 수집 중... 지침에 독립된 단어 실행해를 포함하세요.' ||
            firstLine ===
            '지침 수집 중... 추가 메시지가 없으면 5초 후 실행합니다.';
        })
      ) {
        return trace('split_gap_unverified');
      }
    }

    lastId = id;
  }

  const expected =
    telegram_getExactComposerText(expectedText);

  if (!expected) return trace('source_empty');

  const texts = newer.map(entry => entry.text);

  const matches = [
    texts.join(''),
    texts.join('\n')
  ].some(value =>
    telegram_getExactComposerText(value) === expected
  );

  if (!matches) return trace('source_mismatch');

  const last = newer[newer.length-1];

  try {
    sessionStorage.setItem(
      ctbPendingJobStorageKey(probe.routeToken),
      JSON.stringify({
        version:1,
        chatKey:probe.chatKey,
        key:last.key,
        order:last.order,
        sourceStage:ctbReadRunStage(expected),
        savedAt:Date.now()
      })
    );

    trace('anchor_saved');
    return true;
  } catch {
    return trace('anchor_write_failed');
  }
}

function ctbPendingJobAfterAnchor(entries,anchor) {
  if (
    !Array.isArray(entries) ||
    !anchor ||
    entries.length > 2000
  ) {
    return null;
  }

  const indexes = entries
    .map((entry,index) =>
      entry.key === anchor.key ? index : -1
    )
    .filter(index => index >= 0);

  if (indexes.length !== 1) return null;

  const boundary = entries[indexes[0]];

  let previous = ctbPendingJobNumericId(boundary);

  if (
    previous === null ||
    previous !== anchor.order ||
    !boundary.key.startsWith('out:')
  ) {
    return null;
  }

  const range = entries.slice(indexes[0]+1);

  if (range.length > 200) return null;

  let job = null;
  let length = 0;

  for (const entry of range) {
    const id = ctbPendingJobNumericId(entry);

    if (
      id === null ||
      id !== previous+1 ||
      !entry.key.startsWith('in:')
    ) {
      return null;
    }

    previous = id;

    const text = String(entry.text || '');

    length += text.length;

    if (length > 250000) return null;

    const lines = text.split('\n')
      .map(line => line.trim());

    for (const line of lines) {
      const match = line.match(
        /^Job:\s*(J\d{4,}-\d{6}-\d{2,})$/
      );

      if (!match) continue;

      if (job && job.jobId !== match[1]) {
        return null;
      }

      if (!job) {
        job = {
          jobId:match[1],
          key:entry.key,
          order:entry.order,
          runStage:ctbReadJobStage(text)
        };
      }
    }

    for (const line of lines) {
      const signal = line.match(
        /^CTB_REPORT_(?:BEGIN|READY)\s+(J\d{4,}-\d{6}-\d{2,})\b/
      );

      if (
        signal &&
        (!job || signal[1] !== job.jobId)
      ) {
        return null;
      }
    }
  }

  return job;
}

function ctbReadCancelledJobHint(token) {
  try {
    const anchor = JSON.parse(
      sessionStorage.getItem(
        ctbPendingJobStorageKey(token)
      ) || 'null'
    );

    const chatKey = telegram_getCurrentChatKey();

    if (
      anchor?.version !== 1 ||
      !chatKey ||
      anchor.chatKey !== chatKey ||
      !Number.isFinite(anchor.savedAt) ||
      Date.now() < anchor.savedAt ||
      Date.now()-anchor.savedAt >= 43200000
    ) return null;

    const root = telegram_findMessageRoot();
    if (!root) return null;

    const entries = Array.from(
      root.querySelectorAll('.bubble')
    ).map(bubble =>
      telegram_cacheBubbleDescriptor(
        bubble,
        telegram_cacheIsOutgoingBubble(bubble)
          ? 'out' : 'in'
      )
    );

    const indexes = entries.map((entry,i) =>
      entry.key === anchor.key &&
      entry.order === anchor.order ? i : -1
    ).filter(i => i >= 0);

    if (indexes.length !== 1) return null;

    const start = indexes[0];

    const nextOutgoing = entries.findIndex(
      (entry,i) =>
        i > start &&
        entry.key.startsWith('out:')
    );

    const segment = entries.slice(
      start,
      nextOutgoing >= 0
        ? nextOutgoing : entries.length
    );

    const job = ctbPendingJobAfterAnchor(
      segment,anchor
    );

    if (!job) return null;

    return {
      jobId:job.jobId,
      jobStage:job.runStage || '',
      sourceStage:
        ctbTraceStage(anchor.sourceStage) ||
        ctbReadLegacyPendingStage(token),
      outgoingOrder:anchor.order,
      recoveryAnchor:{
        chatKey,
        key:job.key,
        order:job.order
      }
    };
  } catch {
    return null;
  }
}

function ctbPendingSendProof(probe) {
  try {
    if (!probe?.routeToken) return null;

    if (probe.pendingSend) {
      ctbPersistPendingJobAnchor(
        probe,
        probe.pendingSend.text,
        probe.pendingSend.baseline
      );
    }

    const proof =
      ctbReadCancelledJobHint(probe.routeToken);

    if (proof && probe.pendingSend) {
      proof.sourceStage =
        ctbReadRunStage(probe.pendingSend.text) ||
        proof.sourceStage;
    }

    return proof;
  } catch {
    return null;
  }
}

const ctbPendingJobRecoveryRequests = new Set();

function ctbRestorePendingTelegramJob(token) {
  if (
    SITE !== 'telegram' ||
    typeof token !== 'string' ||
    !token ||
    ctbReportProbes.has(token) ||
    ctbPendingJobRecoveryRequests.has(token) ||
    Array.from(ctbReportProbes.values())
      .some(probe => probe.active)
  ) {
    return false;
  }

  let anchor;

  try {
    anchor = JSON.parse(
      sessionStorage.getItem(
        ctbPendingJobStorageKey(token)
      ) || 'null'
    );
  } catch {
    return false;
  }

  const chatKey = telegram_getCurrentChatKey();

  if (
    anchor?.version !== 1 ||
    !chatKey ||
    anchor.chatKey !== chatKey ||
    !Number.isFinite(anchor.savedAt) ||
    Date.now()-anchor.savedAt < 0 ||
    Date.now()-anchor.savedAt >= 43200000
  ) {
    return false;
  }

  const root = telegram_findMessageRoot();

  if (!root) return false;

  const entries = Array.from(
    root.querySelectorAll('.bubble')
  ).map(bubble =>
    telegram_cacheBubbleDescriptor(
      bubble,
      telegram_cacheIsOutgoingBubble(bubble)
        ? 'out' : 'in'
    )
  );

  const job =
    ctbPendingJobAfterAnchor(entries,anchor);

  if (!job) return false;

  ctbPendingJobRecoveryRequests.add(token);

  chrome.runtime.sendMessage({
    action:'ctbAutoReturnJob',
    token,
    jobId:job.jobId,
    runStage:job.runStage || '',
    sendProof:ctbReadCancelledJobHint(token),
    recoveryAnchor:{
      chatKey,
      key:job.key,
      order:job.order
    }
  },function(result) {
    const error = chrome.runtime.lastError;

    ctbPendingJobRecoveryRequests.delete(token);

    if (!error && result?.ok === true) {
      ctbClearPendingSendCheckpoint(token);
      try {
        sessionStorage.removeItem(
          ctbPendingJobStorageKey(token)
        );
      } catch {}
    }
  });

  return true;
}

function ctbRegisterReportProbe(
  routeToken,
  runStage = '',
  boundedOnly = false
) {
  if (
    typeof routeToken !== 'string' ||
    !routeToken
  ) {
    return null;
  }

  let removedInactiveProbe = false;

  for (const [token, probe] of ctbReportProbes) {
    if (!probe.active) {
      ctbReportProbes.delete(token);
      removedInactiveProbe = true;
    }
  }

  if (removedInactiveProbe) {
    ctbRenderReportJobList();
  }

  if (ctbReportProbes.has(routeToken)) {
    return null;
  }

  const activeProbes =
    Array.from(ctbReportProbes.values())
      .filter(function(probe) {
        return probe.active;
      });

  // 기존 단일 수집기는 계속 재사용하되,
  // 이미 사용 중이면 독립 인스턴스를 생성한다.
  const probe = activeProbes.includes(ctbReportProbe)
    ? ctbCreateReportProbe(routeToken)
    : ctbReportProbe;

  ctbReportProbes.set(routeToken, probe);
  ctbRenderReportJobList();
  probe.runStage = runStage;
  probe.boundedOnly = boundedOnly === true;
  ctbReportProbeArm(routeToken, probe);

  return probe;
}

const ctbReportDispatchState = {
  ownerJobId: '',
  blockedJobId: '',
  knownJobIds: new Set(),
  rejectedJobIds:new Set()
};

function ctbReportDispatchFail(probes, reason) {
  for (const probe of new Set(probes)) {
    if (!probe?.active) continue;

    ctbReportProbeStop(
      'ambiguous',
      reason,
      'err',
      probe
    );
  }

  ctbReportDispatchState.ownerJobId = '';
}

const CTB_TRACE_KEY = 'ctb_trace_v2';

function ctbTraceRead() {
  try {
    const data = JSON.parse(
      sessionStorage.getItem(CTB_TRACE_KEY) || '{}'
    );
    return {
      events:Array.isArray(data.events)
        ? data.events.slice(-120) : [],
      lastFailure:data.lastFailure || null
    };
  } catch {
    return {events:[],lastFailure:null};
  }
}

function ctbTrace(event,detail,failure=false) {
  try {
    const data = ctbTraceRead();
    const item = {at:Date.now(),event,...detail};
    data.events.push(item);
    data.events = data.events.slice(-120);
    if (failure) data.lastFailure = item;
    sessionStorage.setItem(
      CTB_TRACE_KEY,JSON.stringify(data)
    );
  } catch {}
}

function ctbTraceJob(value) {
  return /^J[0-9]{4,}-[0-9]{6}-[0-9]{2,}$/.test(value || '')
    ? value : '';
}

function ctbTraceStage(value) {
  return /^[0-9]+(?:-[0-9]+){1,2}$/.test(value || '')
    ? value : '';
}

function ctbTraceProbe(probe) {
  return probe ? {
    stage:ctbTraceStage(probe.runStage),
    jobId:ctbTraceJob(probe.jobId),
    active:!!probe.active,
    status:probe.status,
    confirmed:!!probe.jobConfirmed,
    begin:!!probe.beginSeen,
    ready:!!probe.readySeen,
    beginSequence:probe.beginSequence || '',
    readySequence:probe.readySequence || '',
    bounded:!!probe.boundedOnly,
    pendingSend:!!probe.pendingSend,
    foreignJob:ctbTraceJob(probe.foreignReport?.jobId),
    foreignDuringOwnReport:!!probe.foreignDuringOwnReport,
    candidates:probe.candidates?.length || 0
  } : null;
}

function ctbTraceDispatch() {
  return {
    ownerJobId:ctbTraceJob(ctbReportDispatchState.ownerJobId),
    blockedJobId:ctbTraceJob(ctbReportDispatchState.blockedJobId),
    probes:Array.from(new Set(ctbReportProbes.values()))
      .slice(-30).map(ctbTraceProbe)
  };
}

function ctbTraceHeader(source) {
  const lines = String(source || '')
    .split(String.fromCharCode(10))
    .map(line=>line.trim()).filter(Boolean);

  const index = lines.findIndex(line =>
    line.startsWith('Job:') &&
    ctbTraceJob(line.slice(4).trim())
  );

  const shape = line => Array.from(
    String(line || '').slice(0,48)
  ).map(ch=>{
    if ('RUN·[]-'.includes(ch)) return ch;
    if (ch >= '0' && ch <= '9') return '#';
    if (!ch.trim()) return ' ';
    if ([8203,65279,160].includes(ch.charCodeAt(0)))
      return '<U'+ch.charCodeAt(0)+'>';
    return '?';
  }).join('');

  const next = lines[index+1] || '';
  const after = lines[index+2] || '';
  const end = after.indexOf(']');

  return {
    parsedStage:ctbTraceStage(ctbReadJobStage(source)),
    runShape:shape(next),
    nextLineShape:shape(after),
    bracketStage:after.startsWith('[') && end>0
      ? ctbTraceStage(after.slice(1,end)) : '',
    queued:lines.includes('Status: QUEUED')
  };
}

function ctbTraceStopReason(message) {
  const reasons = [
    ['서로 다른 Job 보고서 중첩','different_job_overlap'],
    ['보고서 소유 작업 중복','multiple_report_owners'],
    ['완료보고 소유 Job 불일치','ready_owner_mismatch'],
    ['BEGIN/READY Job 불일치','begin_ready_job_mismatch'],
    ['보고서 제어 신호 중복','duplicate_control_signal'],
    ['Job 보고 구간 중첩','foreign_report_overlap'],
    ['보고 도중 다른 Job','foreign_during_report'],
    ['보고 시작 Job ID 불일치','begin_job_mismatch'],
    ['보고 시작 R번호 불일치','begin_sequence_mismatch'],
    ['종료 신호 Job ID 불일치','ready_job_mismatch'],
    ['BEGIN/READY R번호 불일치','sequence_mismatch'],
    ['Job 등록 확인 실패','job_registration_failed'],
    ['Job 연결 증거 부족','send_proof_missing'],
    ['Telegram 채팅이 변경됨','telegram_chat_changed'],
    ['완료보고 결합 실패','report_merge_failed'],
    ['보고서 복원 미확인','report_recovery_failed'],
    ['수집 상한 초과','report_limit'],
    ['이전 RUN 종료','latest_run_replaced'],
    ['자동전달 취소','cancelled'],
    ['감지 예약 취소','cancelled']
  ];
  return reasons.find(item =>
    String(message || '').includes(item[0])
  )?.[1] || 'other';
}

function ctbReadCancelledJobId(text) {
  const lines = normalizeBridgeText(text)
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  if (
    lines[0] !== 'RUNNING RUN을 취소했습니다.' ||
    lines[2] !== 'Status: CANCELLED'
  ) return '';

  return lines[1]?.match(
    /^Job:\s*(J\d{4,}-\d{6}-\d{2,})$/
  )?.[1] || '';
}

function ctbObserveRegisteredReportProbes(descriptor) {
  if (ctbReadCancelledJobId(descriptor?.text)) {
    return;
  }

  const active = Array.from(
    new Set(ctbReportProbes.values())
  ).filter(function(probe) {
    return probe.active;
  });

  if (!active.length) {
    ctbReportDispatchState.ownerJobId = '';
    ctbReportDispatchState.blockedJobId = '';
    return;
  }

  if (!descriptor?.key || !descriptor?.text) {
    return;
  }

  const source = normalizeBridgeText(
    descriptor.text
  );

  const jobLine = source
    .split('\n')
    .map(line => line.trim())
    .find(line =>
      /^Job:\s*J\d{4,}-\d{6}-\d{2,}$/.test(line)
    );

  if (jobLine) {
    const jobId = jobLine.replace(/^Job:\s*/, '');

    const registered = Array.from(
      new Set(ctbReportProbes.values())
    ).find(probe => probe.jobId === jobId);

    ctbTrace('job_seen',{
      jobId:ctbTraceJob(jobId),
      messageOrder:descriptor.order,
      registered:!!registered,
      known:ctbReportDispatchState.knownJobIds.has(jobId),
      rejected:ctbReportDispatchState.rejectedJobIds.has(jobId),
      header:ctbTraceHeader(source),
      ...ctbTraceDispatch()
    });

    if (registered) {
      if (registered.active) {
        ctbReportProbeObserve(
          descriptor,
          registered
        );
      }
      return;
    }

    if (
      ctbReportDispatchState.knownJobIds.has(jobId) ||
      ctbReportDispatchState.rejectedJobIds.has(jobId)
    ) {
      return;
    }

    const stage = ctbReadJobStage(source);

    const decisions = [];
    const pending = active.filter(probe => {
      if (!probe.active || probe.jobId) {
        decisions.push({
          probe:ctbTraceProbe(probe),
          reason:'already_registered_or_inactive'
        });
        return false;
      }

      if (!stage) {
        const proof = ctbPendingSendProof(probe);

        decisions.push({
          probe:ctbTraceProbe(probe),
          reason:'missing_parsed_stage',
          proofPresent:!!proof,
          proofJobId:ctbTraceJob(proof?.jobId),
          proofJobMatches:proof?.jobId === jobId,
          proofMessageMatches:
            proof?.recoveryAnchor?.key === descriptor.key
        });

        return (
          proof?.jobId === jobId &&
          proof?.recoveryAnchor?.key === descriptor.key
        );
      }

      decisions.push({
        probe:ctbTraceProbe(probe),
        reason:probe.runStage
          ? (probe.runStage === stage
            ? 'stage_match' : 'stage_mismatch')
          : 'legacy_stage_selection'
      });

      return probe.runStage
        ? probe.runStage === stage
        : !active.some(other =>
            other !== probe &&
            !other.jobId &&
            other.runStage === stage
          );
    });

    ctbTrace('job_match',{
      jobId:ctbTraceJob(jobId),
      receivedStage:ctbTraceStage(stage),
      messageOrder:descriptor.order,
      matchedCount:pending.length,
      decisions
    },pending.length !== 1);

    if (pending.length !== 1) {
      ctbDiagEvent(
        'job',
        pending.length ? 'multiple' : 'unmatched'
      );
      return;
    }

    ctbReportProbeObserve(
      descriptor,
      pending[0]
    );

    return;
  }

  // 단일 Job의 기존 검증·수집 방식은 유지한다.
  if (
    active.length === 1 &&
    !active[0].boundedOnly &&
    ctbReportProbes.size === 1 &&
    ctbReportDispatchState.knownJobIds.size <= 1 &&
    !ctbReportDispatchState.blockedJobId
  ) {
    ctbReportProbeObserve(
      descriptor,
      active[0]
    );

    if (!active[0].active) {
      ctbReportDispatchState.ownerJobId = '';
    }

    return;
  }

  const parsed = ctbReportProbeParseMessage(
    source
  );

  if (
    parsed.beginSignals.length > 1 ||
    parsed.readySignals.length > 1
  ) {
    ctbReportDispatchFail(
      active,
      '⚠️ 보고서 제어 신호 중복 · 수동전달 필요'
    );
    return;
  }

  const begin = parsed.beginSignals[0] || null;
  const ready = parsed.readySignals[0] || null;

  if (begin || ready) {
    ctbTrace('report_signal',{
      begin,ready,
      messageOrder:descriptor.order,
      emptyOwnerMatchesPending:
        !ctbReportDispatchState.ownerJobId &&
        active.some(probe=>!probe.jobId),
      ...ctbTraceDispatch()
    });
  }

  // 다른 미등록 Job의 보고서가 끝날 때까지
  // 본문을 어떤 수집기에도 전달하지 않는다.
  if (ctbReportDispatchState.blockedJobId) {
    if (
      ready?.jobId ===
      ctbReportDispatchState.blockedJobId
    ) {
      ctbReportDispatchState.blockedJobId = '';
    }
    return;
  }

  const collecting = active.filter(probe =>
    probe.beginSeen && !probe.readySeen
  );

  if (collecting.length > 1) {
    ctbReportDispatchFail(
      collecting,
      '⚠️ 보고서 소유 작업 중복 · 수동전달 필요'
    );
    return;
  }

  const owner = active.find(probe =>
    !!probe.jobId &&
    probe.jobId ===
    ctbReportDispatchState.ownerJobId
  ) || collecting[0] || null;

  if (begin) {
    const target = active.find(probe =>
      probe.jobId === begin.jobId
    );

    if (
      ready &&
      ready.jobId !== begin.jobId
    ) {
      ctbReportDispatchFail(
        [owner, target],
        '⚠️ BEGIN/READY Job 불일치'
      );
      return;
    }

    if (!target && !owner) {
      if (!ready) {
        ctbReportDispatchState.blockedJobId =
          begin.jobId;
      }

      return;
    }

    if (!target || (owner && owner !== target)) {
      ctbReportDispatchFail(
        [owner, target],
        '⚠️ 서로 다른 Job 보고서 중첩'
      );

      if (!ready) {
        ctbReportDispatchState.blockedJobId =
          begin.jobId;
      }

      return;
    }

    ctbReportDispatchState.ownerJobId =
      target.jobId;

    ctbReportProbeObserve(
      descriptor,
      target
    );

    if (ready || !target.active) {
      ctbReportDispatchState.ownerJobId = '';
    }

    return;
  }

  if (ready) {
    const target = active.find(probe =>
      probe.jobId === ready.jobId
    );

    if (!owner || owner !== target) {
      ctbReportDispatchFail(
        [owner, target],
        '⚠️ 완료보고 소유 Job 불일치'
      );
      return;
    }

    ctbReportProbeObserve(
      descriptor,
      owner
    );

    ctbReportDispatchState.ownerJobId = '';
    return;
  }

  // 여러 작업이 대기 중일 때는
  // BEGIN으로 확인된 Job에만 본문을 전달한다.
  if (owner) {
    ctbReportProbeObserve(
      descriptor,
      owner
    );
  }
}

function ctbSyncRegisteredCancelledRoutes(routes) {
  for (const probe of ctbReportProbes.values()) {
    if (probe.routeToken) {
      ctbSyncCancelledAutoReturnRoute(
        routes,
        probe
      );
    }
  }
}

const CTB_REPORT_PROBE_MAX_CANDIDATES = 200;
const CTB_REPORT_PROBE_MAX_TEXT_LENGTH = 250000;
const CTB_REPORT_BEGIN_RE =
  /^CTB_REPORT_BEGIN (J\d{4,}-\d{6}-\d{2,}) (R[1-9]\d*)$/;
const CTB_REPORT_READY_RE =
  /^CTB_REPORT_READY (J\d{4,}-\d{6}-\d{2,}) (R[1-9]\d*)$/;

function ctbReportProbeParseMessage(text) {
  const source = normalizeBridgeText(text);
  const lines = source.split('\n');
  const beginSignals = [];
  const readySignals = [];
  const bodyLines = [];

  lines.forEach(function(line) {
    const trimmed = line.trim();
    const begin = trimmed.match(CTB_REPORT_BEGIN_RE);
    const ready = trimmed.match(CTB_REPORT_READY_RE);

    if (begin) {
      beginSignals.push({
        jobId: begin[1],
        sequence: begin[2]
      });
      return;
    }

    if (ready) {
      readySignals.push({
        jobId: ready[1],
        sequence: ready[2]
      });
      return;
    }

    bodyLines.push(line);
  });

  while (bodyLines.length && !bodyLines[0].trim()) {
    bodyLines.shift();
  }

  while (
    bodyLines.length &&
    !bodyLines[bodyLines.length - 1].trim()
  ) {
    bodyLines.pop();
  }

  return {
    beginSignals: beginSignals,
    readySignals: readySignals,
    body: bodyLines.join('\n')
  };
}

function ctbReportProbeClassifyJobSignals(
  beginSignal,
  readySignal,
  probe = ctbReportProbe
) {
  const ownJobId = probe.jobId;

  const ownBegin = !!(
    beginSignal &&
    beginSignal.jobId === ownJobId
  );

  const ownReady = !!(
    readySignal &&
    readySignal.jobId === ownJobId
  );

  const otherBegin = !!(
    beginSignal &&
    !ownBegin
  );

  const otherReady = !!(
    readySignal &&
    !ownReady
  );

  if (
    (ownBegin || ownReady) &&
    (otherBegin || otherReady)
  ) {
    return 'ambiguous';
  }

  const foreign = probe.foreignReport;

  if (foreign) {
    if (ownBegin || ownReady) {
      return 'ambiguous';
    }

    if (
      beginSignal &&
      (
        beginSignal.jobId !== foreign.jobId ||
        beginSignal.sequence !== foreign.sequence
      )
    ) {
      return 'ambiguous';
    }

    if (readySignal) {
      if (
        readySignal.jobId !== foreign.jobId ||
        readySignal.sequence !== foreign.sequence
      ) {
        return 'ambiguous';
      }

      probe.foreignReport = null;
    }

    return 'ignore';
  }

  if (otherBegin) {
    if (probe.beginSeen) {
      return 'ambiguous';
    }

    if (
      readySignal &&
      (
        readySignal.jobId !== beginSignal.jobId ||
        readySignal.sequence !== beginSignal.sequence
      )
    ) {
      return 'ambiguous';
    }

    probe.foreignJobSeen = true;

    probe.foreignReport = readySignal
      ? null
      : {
          jobId: beginSignal.jobId,
          sequence: beginSignal.sequence
        };

    return 'ignore';
  }

  if (otherReady) {
    if (probe.beginSeen) {
      return 'ambiguous';
    }

    probe.foreignJobSeen = true;

    return 'ignore';
  }

  if (
    !probe.beginSeen &&
    probe.foreignJobSeen &&
    !ownBegin &&
    !ownReady
  ) {
    return 'ignore';
  }

  return 'own';
}

function ctbReportProbeAddCandidate(
  descriptor,
  text,
  probe = ctbReportProbe
) {
  if (!text || !text.trim()) return true;

  const existing = probe.candidates.find(
    function(item) {
      return item.key === descriptor.key;
    }
  );

  if (existing) {
    existing.text = text;
    existing.order = descriptor.order;
    return true;
  }

  probe.candidates.push({
    key: descriptor.key,
    order: descriptor.order,
    sequence: probe.nextCandidateSequence++,
    text: text
  });

  return (
    probe.candidates.length <=
    CTB_REPORT_PROBE_MAX_CANDIDATES
  );
}

function ctbReportProbeBuildResult(
  probe = ctbReportProbe
) {
  const candidates = probe.candidates.slice();

  if (!candidates.length) {
    return {
      ok: false,
      error: '완료보고 본문 없음'
    };
  }

  const allHaveOrder = candidates.every(function(item) {
    return Number.isFinite(Number(item.order));
  });

  if (allHaveOrder) {
    const usedOrders = new Set();

    for (const item of candidates) {
      const order = Number(item.order);

      if (usedOrders.has(order)) {
        return {
          ok: false,
          error: '완료보고 순서 충돌'
        };
      }

      usedOrders.add(order);
    }

    candidates.sort(function(a, b) {
      return Number(a.order) - Number(b.order);
    });
  } else {
    candidates.sort(function(a, b) {
      return a.sequence - b.sequence;
    });
  }

  const text = candidates
    .map(function(item) {
      return item.text;
    })
    .join('\n\n');

  if (
    !text.trim() ||
    text.length > CTB_REPORT_PROBE_MAX_TEXT_LENGTH
  ) {
    return {
      ok: false,
      error: '완료보고 길이 확인 필요'
    };
  }

  return {
    ok: true,
    text: text,
    candidateCount: candidates.length
  };
}

function ctbReportProbeShow(
  message,
  type,
  probe = ctbReportProbe
) {
  const panel = document.getElementById('ctb-tg-panel');
  const statusEl = panel?.querySelector('#ctb-status');

  if (statusEl) {
    setPanelStatus(statusEl, message, type || '');
  }

  ctbRenderReportJobList();

  const copyButton = panel?.querySelector(
    '#ctb-report-probe-copy'
  );

  if (copyButton) {
    const canCopy =
      probe.status === 'ready_detected' &&
      probe.candidates.length > 0;

    copyButton.style.display =
      canCopy ? 'block' : 'none';
  }
}

function ctbReportProbeStop(
  status,
  message,
  type,
  probe = ctbReportProbe
) {
  ctbTrace('probe_stop',{
    status,
    reason:ctbTraceStopReason(message),
    probe:ctbTraceProbe(probe),
    ...ctbTraceDispatch()
  },status === 'ambiguous' || status === 'timeout');

  probe.active = false;
  probe.status = status;
  ctbDiagEvent('probe',status);

  ctbReportProbeShow(message, type, probe);

  console.info('[CTB REPORT PROBE]', {
    status: status,
    jobId: probe.jobId,
    beginSeen: probe.beginSeen,
    beginSequence: probe.beginSequence,
    readySequence: probe.readySequence,
    candidateCount: probe.candidates.length
  });
}

function ctbSyncCancelledAutoReturnRoute(
  routes,
  probe = ctbReportProbe
) {
  if (
    SITE !== 'telegram' ||
    !probe.routeToken ||
    !Array.isArray(routes)
  ) {
    return;
  }

  const route = routes.find(function(item) {
    return (
      item?.routingVersion === '061-8' &&
      item?.autoReturn === true &&
      item?.token === probe.routeToken
    );
  });

  if (
    route?.status === 'ambiguous' &&
    route.phase === 'telegram_send_unconfirmed'
  ) {
    probe.pendingSend = null;
    ctbClearPendingSendCheckpoint(probe.routeToken);

    if (probe.active) {
      ctbReportProbeStop(
        'ambiguous',
        '⚠️ Job 연결 증거 부족 · 수동전달 필요',
        'err',
        probe
      );
    }
    return;
  }

  if (
    !route ||
    route.status !== 'cancelled'
  ) {
    return;
  }

  if (
    !probe.active &&
    probe.status !== 'ready_detected'
  ) {
    return;
  }

  ctbClearPendingSendCheckpoint(probe.routeToken);

  if (probe.jobId) {
    ctbReportDispatchState.knownJobIds.add(probe.jobId);
  }

  if (ctbReportDispatchState.ownerJobId === probe.jobId) {
    ctbReportDispatchState.ownerJobId = '';
  }

  if (ctbReportDispatchState.blockedJobId === probe.jobId) {
    ctbReportDispatchState.blockedJobId = '';
  }

  ctbReportProbeStop(
    'cancelled',
    route.phase === 'latest_run_replaced'
      ? '이전 RUN 종료 · 최신 RUN 감시'
      : '⛔ GPT 자동전달 취소됨',
    route.phase === 'latest_run_replaced'
      ? '' : 'err',
    probe
  );

  probe.routeToken = '';
  probe.jobId = '';
  probe.beginSequence = '';
  probe.beginSeen = false;
  probe.readySequence = '';
  probe.readySeen = false;
  probe.candidates = [];
  probe.nextCandidateSequence = 1;
  probe.seen = new Map();
  probe.foreignJobSeen = false;
  probe.foreignReport = null;
  probe.foreignDuringOwnReport = false;
  ctbRenderReportJobList();
}

function ctbReportProbeArm(
  routeToken,
  probe = ctbReportProbe
) {
  if (SITE !== 'telegram') return;

  probe.active = false;

  telegram_ensureAnswerBatchObserver();
  telegram_captureAnswerBatch();

  probe.chatKey = telegram_getCurrentChatKey();
  probe.jobId = '';
  probe.jobConfirmed = false;
  probe.pendingSend = null;
  probe.beginSequence = '';
  probe.beginSeen = false;
  probe.readySequence = '';
  probe.readySeen = false;
  probe.routeToken =
    typeof routeToken === 'string' ? routeToken : '';
  probe.status = 'waiting_job';
  probe.candidates = [];
  probe.nextCandidateSequence = 1;
  probe.seen = new Map();
  probe.foreignJobSeen = false;
  probe.foreignReport = null;
  probe.foreignDuringOwnReport = false;

  telegramAnswerBatchCache.messages.forEach(function(message) {
    probe.seen.set(message.key, message.text);
  });

  probe.active = true;

  ctbReportProbeShow('⏳ Job 등록 감지 대기', '', probe);

  console.info('[CTB REPORT PROBE]', {
    status: 'waiting_job',
    chatKeyMatched: true
  });

  if (probe.routeToken) {
    chrome.storage.local.get(
      ['bridge_auto_return_routes'],
      function(result) {
        ctbSyncCancelledAutoReturnRoute(
          result?.bridge_auto_return_routes,
          probe
        );
      }
    );
  }
}

function ctbReportProbeCancel(
  probe = ctbReportProbe
) {
  if (!probe.active) return;

  ctbReportProbeStop(
    'cancelled',
    '⚠️ 감지 예약 취소',
    'err',
    probe
  );
}

function ctbTelegramRecoveryMessageId(entry) {
  const match = String(entry?.key || '').match(
    /^(?:in|out):(?:data-mid|data-message-id|data-msg-id|data-id):(\d+)$/
  );

  if (
    !match ||
    !Number.isSafeInteger(entry?.order) ||
    entry.order <= 0 ||
    Number(match[1]) !== entry.order
  ) {
    return null;
  }

  return entry.order;
}

function ctbReadTelegramRecoveryRange(entries,route) {
  const anchor = route?.jobRecoveryAnchor;
  const fail = error => ({
    ok:false,ready:false,error
  });

  if (
    !anchor ||
    !/^J\d{4,}-\d{6}-\d{2,}$/.test(route.jobId || '') ||
    ctbTelegramRecoveryMessageId(anchor) === null
  ) return fail('recovery_anchor_invalid');

  const originals = entries.filter(
    entry => entry.key === anchor.key
  );

  if (originals.length > 1) {
    return fail('recovery_anchor_duplicate');
  }

  if (originals.length === 1) {
    const original = originals[0];

    if (
      original.outgoing ||
      ctbTelegramRecoveryMessageId(original) !==
        anchor.order ||
      !normalizeBridgeText(original.text)
        .split('\n')
        .some(line =>
          line.trim() === 'Job: ' + route.jobId
        )
    ) return fail('recovery_anchor_mismatch');
  }

  let previousId = null;
  let sequence = '';
  let totalLength = 0;
  const report = [];

  for (const entry of entries) {
    const id = ctbTelegramRecoveryMessageId(entry);

    if (!sequence && (
      id === null ||
      id <= anchor.order ||
      entry.outgoing
    )) continue;

    const parsed = ctbReportProbeParseMessage(
      entry.text || ''
    );

    const ownBegin = parsed.beginSignals.find(
      signal => signal.jobId === route.jobId
    );

    const ownReady = parsed.readySignals.find(
      signal => signal.jobId === route.jobId
    );

    if (!sequence) {
      if (!ownBegin) {
        if (ownReady) {
          return fail('recovery_begin_missing');
        }
        continue;
      }
      sequence = ownBegin.sequence;
    } else {
      if (
        id === null ||
        id !== previousId + 1 ||
        ownBegin
      ) return fail('recovery_message_gap');
    }

    if (
      entry.outgoing ||
      !entry.text?.trim() ||
      parsed.beginSignals.length > 1 ||
      parsed.readySignals.length > 1 ||
      parsed.beginSignals.some(
        signal => signal.jobId !== route.jobId
      ) ||
      parsed.readySignals.some(
        signal => signal.jobId !== route.jobId
      ) ||
      normalizeBridgeText(entry.text)
        .split('\n')
        .some(line =>
          /^Job:\s*J\d{4,}-\d{6}-\d{2,}$/
            .test(line.trim())
        )
    ) return fail('recovery_report_boundary_invalid');

    previousId = id;
    report.push(entry);
    totalLength += entry.text.length;

    if (
      report.length > CTB_REPORT_PROBE_MAX_CANDIDATES ||
      totalLength > CTB_REPORT_PROBE_MAX_TEXT_LENGTH
    ) return fail('recovery_report_limit');

    if (ownReady) {
      if (ownReady.sequence !== sequence) {
        return fail('recovery_sequence_mismatch');
      }

      return {
        ok:true,
        ready:true,
        entries:report,
        sequence
      };
    }
  }

  return {
    ok:true,
    ready:false,
    entries:[],
    sequence
  };
}

function ctbReadTelegramRecoveryEntries() {
  const root = telegram_findMessageRoot();

  if (!root?.isConnected) return [];

  return Array.from(
    root.querySelectorAll('.bubble')
  ).map(function(bubble) {
    const outgoing =
      telegram_cacheIsOutgoingBubble(bubble);

    return {
      ...telegram_cacheBubbleDescriptor(
        bubble,
        outgoing ? 'out' : 'in'
      ),
      outgoing: outgoing
    };
  });
}

function ctbRestoreTelegramReport(route) {
  if (
    SITE !== 'telegram' ||
    route?.status !== 'awaiting_result' ||
    !route.token ||
    !route.jobRecoveryAnchor ||
    route.jobRecoveryAnchor.chatKey !==
      telegram_getCurrentChatKey()
  ) {
    return {
      ok: false,
      error: 'telegram_recovery_route_invalid'
    };
  }

  const previous = ctbReportProbes.get(route.token);

  if (
    (previous && (
      previous.jobId !== route.jobId ||
      previous.status === 'ready_detected' ||
      previous.status === 'cancelled'
    ))
  ) {
    return {
ok:false,
      error:'telegram_recovery_probe_conflict'
    };
  }

  const entries = ctbReadTelegramRecoveryEntries();
  const range = ctbReadTelegramRecoveryRange(
    entries,
    route
  );

  if (!range.ok) {
    return {
      ok: false,
      error: range.error
    };
  }

  if (!range.ready) {
    if (
      !previous &&
      !range.sequence &&
      !ctbReportDispatchState.ownerJobId &&
      !ctbReportDispatchState.blockedJobId &&
      !Array.from(ctbReportProbes.values()).some(
        probe => probe.active && probe.jobId === route.jobId
      ) &&
      telegram_findMessageRoot()?.isConnected
    ) {
      telegram_ensureAnswerBatchObserver();

      if (
        !ctbReportProbes.has(route.token) &&
        !ctbReportDispatchState.ownerJobId &&
        !ctbReportDispatchState.blockedJobId &&
        telegram_getCurrentChatKey() ===
          route.jobRecoveryAnchor.chatKey &&
        telegramAnswerBatchCache.chatKey ===
          route.jobRecoveryAnchor.chatKey &&
        telegramAnswerBatchCache.root?.isConnected &&
        !Array.from(ctbReportProbes.values()).some(
          probe => probe.active && probe.jobId === route.jobId
        )
      ) {
        const probe = ctbCreateReportProbe(route.token);

        probe.boundedOnly = true;
        probe.active = true;
        probe.chatKey = route.jobRecoveryAnchor.chatKey;
        probe.jobId = route.jobId;
        probe.jobConfirmed = true;
        probe.status = 'waiting_report';

        for (const entry of [
          ...entries,
          ...telegramAnswerBatchCache.messages
        ]) {
          if (entry.key && entry.text) {
            probe.seen.set(entry.key, entry.text);
          }
        }

        ctbReportProbes.set(route.token, probe);
        ctbReportDispatchState.knownJobIds.add(route.jobId);

        ctbTrace('telegram_watch_restored', {
          jobId:ctbTraceJob(route.jobId),
          status:probe.status
        });
      }
    }

    ctbReportProbeShow(
      '⏳ ' + route.jobId + ' 복원 · 완료보고 대기',
      ''
    );

    return {
      ok: true,
      restored: false,
      status: 'recovery_waiting',
      jobId: route.jobId,
      candidateCount: 0
    };
  }

  // 검증된 완료보고 전체를 기존 수집기로 1회 처리.
  // ctbReportProbeArm()은 사용하지 않는다.
  // 기존 메시지를 seen 처리하여 복원 본문을 누락시키기 때문.
  if (previous) previous.active = false;

  if (ctbReportDispatchState.ownerJobId === route.jobId) {
    ctbReportDispatchState.ownerJobId = '';
  }

  if (ctbReportDispatchState.blockedJobId === route.jobId) {
    ctbReportDispatchState.blockedJobId = '';
  }

  const probe = ctbCreateReportProbe(route.token);
  probe.boundedOnly = true;

  probe.active = true;
  probe.chatKey = route.jobRecoveryAnchor.chatKey;
  probe.jobId = route.jobId;
  probe.jobConfirmed = true;
  probe.status = 'waiting_report';

  ctbReportProbes.set(route.token, probe);

  ctbReportDispatchState.knownJobIds.add(
    route.jobId
  );

  for (const entry of range.entries) {
    if (!probe.active) break;

    ctbReportProbeObserve(entry, probe);
  }

  ctbRenderReportJobList();

  const completed =
    probe.status === 'ready_detected';

  if (!completed && probe.active) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ 보고서 복원 미확인 · 수동전달 필요',
      'err',
      probe
    );
  }

  return {
    ok: completed,
    restored: completed,
    status: probe.status,
    jobId: route.jobId,
    candidateCount: probe.candidates.length,
    error: completed ? '' : 'telegram_recovery_incomplete'
  };
}

function ctbReportProbeObserve(
  descriptor,
  probe = ctbReportProbe
) {
  if (
    SITE !== 'telegram' ||
    !probe.active ||
    !descriptor?.key ||
    !descriptor?.text
  ) {
    return;
  }

  if (
    probe.chatKey !==
    telegram_getCurrentChatKey()
  ) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ Telegram 채팅이 변경됨',
      'err',
      probe
    );
    return;
  }

  if (
    probe.seen.get(descriptor.key) ===
    descriptor.text
  ) {
    return;
  }

  probe.seen.set(
    descriptor.key,
    descriptor.text
  );

  const normalizedText = normalizeBridgeText(descriptor.text);
  const lines = normalizedText
    .split('\n')
    .map(function(line) {
      return line.trim();
    });

  const jobLine = lines.find(function(line) {
    return /^Job:\s*J\d{4,}-\d{6}-\d{2,}$/.test(line);
  });

  if (jobLine) {
    const nextJobId = jobLine.replace(/^Job:\s*/, '');
    const runStage = ctbReadJobStage(normalizedText);

    const sendProof = !probe.jobId
      ? ctbPendingSendProof(probe)
      : null;

    if (!probe.jobId && (
      (probe.runStage && runStage &&
       probe.runStage !== runStage) ||
      (!runStage && (
        sendProof?.jobId !== nextJobId ||
        sendProof?.recoveryAnchor?.key !== descriptor.key
      ))
    )) {
      probe.seen.delete(descriptor.key);
      return;
    }

    if (
      probe.jobId &&
      probe.jobId !== nextJobId
    ) {
      probe.foreignJobSeen = true;

      if (probe.beginSeen) {
        probe.foreignDuringOwnReport = true;
      }

      return;
    }

    if (!probe.jobId) {
      probe.jobId = nextJobId;

      if (probe.routeToken) {
        const requestedRouteToken =
          probe.routeToken;

        chrome.runtime.sendMessage({
          action: 'ctbAutoReturnJob',
          token: requestedRouteToken,
          jobId: nextJobId,
          runStage,
          sendProof,
          recoveryAnchor: {
            chatKey: probe.chatKey,
            key: descriptor.key,
            order: descriptor.order
          }
        }, function(result) {
          const runtimeError = chrome.runtime.lastError;

          ctbTrace('job_registration_result',{
            jobId:ctbTraceJob(nextJobId),
            stage:ctbTraceStage(runStage),
            ok:result?.ok === true,
            ignored:result?.ignored === true,
            runtimeError:!!runtimeError,
            reason:CTB_DIAG_CODES.job.includes(result?.reason)
              ? result.reason : '',
            probe:ctbTraceProbe(probe)
          },result?.ok !== true || !!runtimeError);

          ctbDiagEvent(
            'job',
            result?.ignored
              ? 'ignored'
              : !runtimeError && result?.ok
                ? 'confirmed'
                : 'failed'
          );

          if (
            !probe.active ||
            probe.status === 'cancelled' ||
            probe.routeToken !== requestedRouteToken ||
            probe.jobId !== nextJobId
          ) return;

          if (
            result?.ignored === true &&
            result.reason === 'send_proof_pending'
          ) {
            probe.jobId = '';
            probe.jobConfirmed = false;
            probe.status = 'waiting_job';
probe.seen.delete(descriptor.key);
            probe.beginSeen = false;
            probe.readySeen = false;
            probe.candidates = [];
            return;
          }

          if (result?.ignored === true) {
            const rejected =
              ctbReportDispatchState.rejectedJobIds;

            rejected.add(nextJobId);

            if (rejected.size > 100) {
              rejected.delete(
                rejected.values().next().value
              );
            }

            ctbDiagEvent(
              'job',
              result.reason || 'ignored'
            );

            probe.jobId = '';
            probe.jobConfirmed = false;
            probe.status = 'waiting_job';
            probe.candidates = [];
            probe.beginSeen = false;
            probe.readySeen = false;

            ctbReportProbeShow(
              '⏳ 최신 RUN의 Job 확인 대기',
              '',
              probe
            );

            return;
          }

          if (
            runtimeError ||
            result?.ok !== true
          ) {
            ctbReportProbeStop(
              'ambiguous',
              '⚠️ Job 등록 확인 실패 · 수동전달 필요',
              'err',
              probe
            );
            return;
          }

          probe.jobConfirmed = true;
          probe.pendingSend = null;
          ctbClearPendingSendCheckpoint(probe.routeToken);

          const history =
            ctbReportDispatchState.knownJobIds;

          history.add(nextJobId);

          if (history.size > 100) {
            history.delete(
              history.values().next().value
            );
          }
        });
      }

      probe.status = 'waiting_report';

      ctbReportProbeShow(
        '⏳ ' + nextJobId + ' 결과 대기',
        '',
        probe
      );
    }

    return;
  }

  if (!probe.jobId) return;

  const parsed = ctbReportProbeParseMessage(normalizedText);

  if (
    parsed.beginSignals.length > 1 ||
    parsed.readySignals.length > 1
  ) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ 보고서 제어 신호 중복',
      'err',
      probe
    );
    return;
  }

  const beginSignal = parsed.beginSignals[0] || null;
  const readySignal = parsed.readySignals[0] || null;

  if (beginSignal || readySignal) {
    ctbTrace('probe_signal',{
      begin:beginSignal,
      ready:readySignal,
      messageOrder:descriptor.order,
      probe:ctbTraceProbe(probe)
    });
  }

  const jobDisposition =
    ctbReportProbeClassifyJobSignals(
      beginSignal,
      readySignal,
      probe
    );

  if (jobDisposition === 'ignore') {
    return;
  }

  if (jobDisposition === 'ambiguous') {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ Job 보고 구간 중첩 · 수동전달 필요',
      'err',
      probe
    );

    return;
  }

  if (beginSignal) {
    if (beginSignal.jobId !== probe.jobId) {
      ctbReportProbeStop(
        'ambiguous',
        '⚠️ 보고 시작 Job ID 불일치',
        'err',
        probe
      );
      return;
    }

    if (
      probe.beginSeen &&
      probe.beginSequence !== beginSignal.sequence
    ) {
      ctbReportProbeStop(
        'ambiguous',
        '⚠️ 보고 시작 R번호 불일치',
        'err',
        probe
      );
      return;
    }

    if (!probe.beginSeen) {
      probe.beginSeen = true;
      probe.beginSequence = beginSignal.sequence;
      probe.candidates = [];
      probe.nextCandidateSequence = 1;
      probe.status = 'collecting_report';
      ctbReportProbeShow(
        '⏳ ' + probe.jobId + ' ' +
          beginSignal.sequence + ' 완료보고 수집 중',
        '',
        probe
      );
    }
  }

  if (
    probe.boundedOnly &&
    !probe.beginSeen
  ) return;

  if (
    !ctbReportProbeAddCandidate(
      descriptor,
      parsed.body,
      probe
    )
  ) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ 수집 상한 초과 · 확인 필요',
      'err',
      probe
    );
    return;
  }

  if (!readySignal) return;

  if (readySignal.jobId !== probe.jobId) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ 종료 신호 Job ID 불일치',
      'err',
      probe
    );
    return;
  }

  if (
    probe.beginSeen &&
    probe.beginSequence !== readySignal.sequence
  ) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ BEGIN/READY R번호 불일치',
      'err',
      probe
    );
    return;
  }

  if (
    readySignal &&
    readySignal.jobId === probe.jobId &&
    probe.foreignDuringOwnReport
  ) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ 보고 도중 다른 Job 활동 · 수동전달 필요',
      'err',
      probe
    );

    return;
  }

  probe.readySequence = readySignal.sequence;
  probe.readySeen = true;

  const result = ctbReportProbeBuildResult(probe);

  const legacyValid =
    !probe.boundedOnly &&
    !probe.beginSeen &&
    !probe.foreignJobSeen &&
    result.candidateCount === 1;

  const boundedValid =
    probe.beginSeen &&
    result.candidateCount >= 1 &&
    result.candidateCount <= CTB_REPORT_PROBE_MAX_CANDIDATES;

  if (!result.ok || (!legacyValid && !boundedValid)) {
    ctbReportProbeStop(
      'ambiguous',
      '⚠️ 완료보고 결합 실패 · 수동전달 필요',
      'err',
      probe
    );
    return;
  }

  ctbReportProbeStop(
    'ready_detected',
    '✅ ' + readySignal.jobId + ' ' + readySignal.sequence +
      ' 감지 · 후보 ' + result.candidateCount + '개',
    'ok',
    probe
  );

  if (probe.routeToken) {
    const requestedRouteToken =
      probe.routeToken;

    chrome.runtime.sendMessage(
      {
        action: 'ctbAutoReturnReady',
        token: requestedRouteToken,
        jobId: probe.jobId,
        beginSeen: probe.beginSeen,
        beginJobId:
          probe.beginSeen
            ? probe.jobId
            : '',
        beginSequence: probe.beginSequence,
        readyJobId: readySignal.jobId,
        sequence: probe.readySequence,
        candidateCount: result.candidateCount,
        text: result.text
      },
      function(deliveryResult) {
        const runtimeError = chrome.runtime.lastError;

        ctbDiagEvent(
          'delivery',
          runtimeError
            ? 'runtime_error'
            : deliveryResult?.ok
              ? 'ok'
              : 'failed'
        );

        if (
          probe.status === 'cancelled' ||
          probe.routeToken !==
            requestedRouteToken
        ) {
          return;
        }

        if (runtimeError || !deliveryResult?.ok) {
          ctbReportProbeShow(
            '⚠️ GPT 자동전송 미확인 · 수동전달 가능',
            'err',
            probe
          );
          return;
        }

        ctbReportProbeShow(
          '✅ GPT 신규 메시지 확인 완료',
          'ok',
          probe
        );
      }
    );
  }
}

function telegram_storeCachedMessage(
  descriptor
) {
 if (
 !descriptor ||
 !descriptor.key ||
 !descriptor.text
 ) {
 return;
 }

 const existingIndex =
 telegramAnswerBatchCache
 .messageIndexByKey
 .get(descriptor.key);

 if (
 typeof existingIndex ===
 'number'
 ) {
 const existing =
 telegramAnswerBatchCache
 .messages[existingIndex];

 const textChanged =
 existing.text !== descriptor.text;

 existing.text = descriptor.text;

 if (
 typeof descriptor.order ===
 'number'
 ) {
 existing.order =
 descriptor.order;
 }

 telegram_notifyRouteIncoming(
 descriptor
 );

 if (textChanged) {
 ctbObserveRegisteredReportProbes(descriptor);
 }

 return;
 }

 telegramAnswerBatchCache
 .messages
 .push({
 key: descriptor.key,
 order: descriptor.order,
 sequence:
 telegramAnswerBatchCache
 .nextSequence,
 text: descriptor.text
 });

 telegramAnswerBatchCache
 .nextSequence += 1;

 telegram_sortCachedMessages();

 telegram_notifyRouteIncoming(
 descriptor
 );

 ctbObserveRegisteredReportProbes(descriptor);
}

const telegramRouteIncomingKeys =
 new Set();

function telegram_notifyRouteIncoming(
 descriptor
) {
 if (
 SITE !== 'telegram' ||
 !descriptor ||
 !descriptor.key ||
 !descriptor.text ||
 telegramRouteIncomingKeys.has(
 descriptor.key + ':' +
 telegram_cacheHashText(descriptor.text)
 )
 ) {
 return;
 }

 telegramRouteIncomingKeys.add(
 descriptor.key + ':' +
 telegram_cacheHashText(descriptor.text)
 );

 chrome.runtime.sendMessage({
 action: 'telegramRouteIncoming',
 chatKey:
 telegram_getCurrentChatKey(),
 key: descriptor.key,
 order: descriptor.order,
 text: descriptor.text
 }, function() {
 void chrome.runtime.lastError;
 });
}

function telegram_getRouteContext() {
 const bubbles =
 Array.from(
 document.querySelectorAll('.bubble')
 ).filter(
 telegram_cacheIsVisibleBubble
 );

 const bubble =
 bubbles.length
 ? bubbles[bubbles.length - 1]
 : null;

 const routeRoot =
 telegram_findMessageRoot();
 const allBubbles =
 routeRoot
 ? Array.from(
 routeRoot.querySelectorAll('.bubble')
 )
 : bubbles;
 const bubbleIndex =
 bubble ? allBubbles.indexOf(bubble) : -1;

 const descriptor =
 bubble
 ? telegram_cacheBubbleDescriptor(
 bubble,
 telegram_cacheIsOutgoingBubble(bubble)
 ? 'out'
 : 'in'
 )
 : null;

 return {
 chatKey:
 telegram_getCurrentChatKey(),
 anchorKey:
 descriptor?.key || '',
 anchorOrder:
 typeof descriptor?.order === 'number'
 ? descriptor.order
 : (
 bubbleIndex >= 0
 ? bubbleIndex
 : null
 )
 };
}

let telegramRouteReconcileTimer = null;

function telegram_reconcileRouteMessages() {
  if (SITE !== 'telegram') return;

  const chatKey = telegram_getCurrentChatKey();
  const root = telegram_findMessageRoot();

  if (!chatKey || !root) return;

  const cancelled = [];

  for (const bubble of root.querySelectorAll('.bubble')) {
    if (telegram_cacheIsOutgoingBubble(bubble)) continue;

    const entry = telegram_cacheBubbleDescriptor(bubble,'in');
    const jobId = ctbReadCancelledJobId(entry.text);

    if (!jobId) continue;

    cancelled.push({
      jobId,
      key:entry.key,
      order:entry.order
    });
  }

  if (!cancelled.length) return;

  chrome.runtime.sendMessage({
    action:'telegramRouteReconcile',
    chatKey,
    cancelled
  },function() {
    void chrome.runtime.lastError;
  });
}

function telegram_queueRouteReconciliation() {
 if (telegramRouteReconcileTimer) {
 clearTimeout(telegramRouteReconcileTimer);
 }

 telegramRouteReconcileTimer =
 setTimeout(function() {
 telegramRouteReconcileTimer = null;
 telegram_reconcileRouteMessages();
 }, 250);
}

function telegram_captureAnswerBatch() {
 const chatKey =
 telegram_getCurrentChatKey();

 if (!chatKey) {
 return;
 }

 const root =
 telegram_findMessageRoot();

 if (!root) {
 return;
 }

 const bubbles =
 Array.from(
 root.querySelectorAll(
 '.bubble'
 )
 );

 if (!bubbles.length) {
 return;
 }

 let lastOutgoingIndex = -1;
 let latestBoundary = null;

 for (
 let index = 0;
 index < bubbles.length;
 index += 1
 ) {
 const bubble = bubbles[index];

 if (
 !telegram_cacheIsOutgoingBubble(
 bubble
 )
 ) {
 continue;
 }

 lastOutgoingIndex = index;

 latestBoundary =
 telegram_cacheBubbleDescriptor(
 bubble,
 'out'
 );
 }

 const chatChanged =
 telegramAnswerBatchCache.chatKey !==
 chatKey;

 if (chatChanged) {
 telegram_resetAnswerBatchCache(
 chatKey,
 latestBoundary
 );
 } else if (
 telegram_shouldResetForBoundary(
 latestBoundary,
 lastOutgoingIndex,
 bubbles.length,
 root
 )
 ) {
 telegram_resetAnswerBatchCache(
 chatKey,
 latestBoundary
 );
 } else if (
 !telegramAnswerBatchCache.chatKey
 ) {
 telegramAnswerBatchCache.chatKey =
 chatKey;
 }

 for (
 let index = lastOutgoingIndex + 1;
 index < bubbles.length;
 index += 1
 ) {
 const bubble = bubbles[index];

 if (
 telegram_cacheIsOutgoingBubble(
 bubble
 )
 ) {
 continue;
 }

 const descriptor =
 telegram_cacheBubbleDescriptor(
 bubble,
 'in'
 );

 telegram_storeCachedMessage(
 descriptor
 );
 }
}

function telegram_queueAnswerBatchCapture() {
 if (
 telegramAnswerBatchCache.captureQueued
 ) {
 return;
 }

 telegramAnswerBatchCache.captureQueued =
 true;

 queueMicrotask(function() {
 telegramAnswerBatchCache.captureQueued =
 false;

 telegram_captureAnswerBatch();
 telegram_queueRouteReconciliation();
 });
}

function telegram_ensureAnswerBatchObserver() {
 const root =
 telegram_findMessageRoot();

 if (!root) {
 return;
 }

 if (
 telegramAnswerBatchCache.root ===
 root &&
 telegramAnswerBatchCache.observer
 ) {
 telegram_captureAnswerBatch();
 telegram_queueRouteReconciliation();
 return;
 }

 if (
 telegramAnswerBatchCache.observer
 ) {
 telegramAnswerBatchCache
 .observer
 .disconnect();
 }

 telegramAnswerBatchCache.root = root;

 telegramAnswerBatchCache.observer =
 new MutationObserver(
 telegram_queueAnswerBatchCapture
 );

 telegramAnswerBatchCache
 .observer
 .observe(
 root,
 {
 subtree: true,
 childList: true,
 characterData: true
 }
 );

 telegram_captureAnswerBatch();
 telegram_queueRouteReconciliation();
}

function telegram_getAllLastBotMessages() {
 telegram_ensureAnswerBatchObserver();
 telegram_captureAnswerBatch();

 return telegramAnswerBatchCache
 .messages
 .map(function(message) {
 return message.text;
 })
 .filter(Boolean)
 .join('\n\n');
}

if (
 location.hostname ===
 'web.telegram.org' ||
 location.hostname.endsWith('.telegram.org'
 )
) {
 telegram_ensureAnswerBatchObserver();

 telegramAnswerBatchCache.ensureTimer =
 setInterval(
 telegram_ensureAnswerBatchObserver,
 1000
 );

 telegramAnswerBatchCache.routeTimer =
 setInterval(
 telegram_reconcileRouteMessages,
 1500
 );
}

function telegram_getLastBotMessage() {
  // ── K 버전: .bubble:not(.is-out) ──
  const bubbles = document.querySelectorAll('.bubble:not(.is-out)');
  if (bubbles.length) {
    const last = bubbles[bubbles.length - 1];
    const text = last.querySelector('.text, .message, [class*="text-content"]')?.innerText?.trim();
    if (text) return text;
  }

  // ── A 버전: .messages-container .message ──
  const aMsgs = document.querySelectorAll('.messages-container .message, [data-message-id]');
  const aBotMsgs = Array.from(aMsgs).filter(m =>
    !m.classList.contains('own') && !m.classList.contains('is-outgoing')
  );
  if (aBotMsgs.length) {
    const last = aBotMsgs[aBotMsgs.length - 1];
    const text = last.querySelector('.text-content, .message-text, [data-message-text]')?.innerText?.trim();
    if (text) return text;
  }

  return null;
}

function telegram_joinLastTwoReplies(texts) {
  return texts
    .filter(text =>
      typeof text === 'string' &&
      text.trim()
    )
    .slice(-2)
    .join('\n\n');
}

function telegram_getLastTwoBotMessages() {
  const chatKey = telegram_getCurrentChatKey();
  const root = telegram_findMessageRoot();

  if (!chatKey || !root) return null;

  telegram_ensureAnswerBatchObserver();
  telegram_captureAnswerBatch();

  // 최신 답변 묶음의 캐시를 우선 사용.
  // DOM에서 제거된 최근 답변도 보존.
  if (
    telegramAnswerBatchCache.chatKey === chatKey
  ) {
    const cached = telegramAnswerBatchCache
      .messages
      .map(message => message.text)
      .filter(text =>
        typeof text === 'string' &&
        text.trim()
      );

    if (cached.length >= 2) {
      return telegram_joinLastTwoReplies(cached);
    }
  }

  // K 버전: 현재 대화의 수신 메시지만 선택.
  const bubbles = Array.from(
    root.querySelectorAll('.bubble')
  ).filter(bubble =>
    !telegram_cacheIsOutgoingBubble(bubble) &&
    !bubble.closest(
      '[hidden],[aria-hidden="true"],[inert]'
    )
  );

  if (bubbles.length) {
    const texts = bubbles.map(bubble =>
      telegram_cacheBubbleDescriptor(
        bubble,'in'
      ).text
    );

    const result =
      telegram_joinLastTwoReplies(texts);

    if (result) return result;
  }

  // A 버전 fallback: 중첩 메시지 중복 제외.
  const candidates = Array.from(
    root.querySelectorAll(
      '.messages-container .message,' +
      '[data-message-id]'
    )
  ).filter(node =>
    !node.closest(
      '.own,.is-outgoing,.is-out,' +
      '[hidden],[aria-hidden="true"],[inert]'
    )
  );

  const messages = candidates.filter(node =>
    !candidates.some(other =>
      other !== node && other.contains(node)
    )
  );

  const texts = messages.map(message =>
    message.querySelector(
      '.text-content,' +
      '.message-text,' +
      '[data-message-text]'
    )?.innerText?.trim() || ''
  );

  return telegram_joinLastTwoReplies(texts) || null;
}

// tgCopyMode에 따라 적절한 함수 호출 (파라미터로 전달받은 mode 사용)
function telegram_getMessageForMode(mode) {
  if (mode === 'all') {
    const all = telegram_getAllLastBotMessages();
    if (all) return all;
    return telegram_getLastBotMessage();
  }

  return telegram_getLastTwoBotMessages();
}

const TELEGRAM_SEND_BUTTON_SELECTOR = 'button.btn-send, ' + 'button.bubbles-corner-button:not(.chat-secondary-button), ' + 'button[aria-label*="Send"], ' + 'button[aria-label*="보내"]';
const TELEGRAM_SAFE_INSTRUCTION_CHUNK_LIMIT = 900;
const TELEGRAM_SAFE_LONG_LINE_LIMIT = 1400;

function telegram_splitTextIntoChunks(
  text
) {
  const source =
    telegram_getExactComposerText(text);

  if (!source) {
    return {
      ok: false,
      chunks: [],
      source: '',
      error: '전송할 내용이 없어요.'
    };
  }

  if (
    source.length <=
    TELEGRAM_SAFE_INSTRUCTION_CHUNK_LIMIT
  ) {
    return {
      ok: true,
      chunks: [source],
      source: source
    };
  }

  const chunks = [];
  let offset = 0;

  while (offset < source.length) {
    const remaining = source.length - offset;

    if (
      remaining <=
      TELEGRAM_SAFE_INSTRUCTION_CHUNK_LIMIT
    ) {
      chunks.push(source.slice(offset));
      break;
    }

    const normalLimit =
      offset +
      TELEGRAM_SAFE_INSTRUCTION_CHUNK_LIMIT;
    let boundary = source.lastIndexOf(
      '\n',
      normalLimit
    );

    if (boundary <= offset) {
      const forwardBoundary = source.indexOf(
        '\n',
        normalLimit
      );

      if (
        forwardBoundary < 0 ||
        forwardBoundary - offset >
          TELEGRAM_SAFE_LONG_LINE_LIMIT
      ) {
        return {
          ok: false,
          chunks: [],
          source: source,
          error:
            '1400자 안에 줄바꿈이 없는 긴 줄은 원문을 보존해 안전하게 분할할 수 없어 전송을 중단했습니다.'
        };
      }

      boundary = forwardBoundary;
    }

    const chunk = source.slice(offset, boundary);

    if (!chunk) {
      return {
        ok: false,
        chunks: [],
        source: source,
        error:
          'Telegram 메시지 경계를 안전하게 결정하지 못했습니다.'
      };
    }

    chunks.push(chunk);
    offset = boundary + 1;
  }

  if (chunks.join('\n') !== source) {
    return {
      ok: false,
      chunks: [],
      source: source,
      error:
        'Telegram 메시지 분할 후 원문 재구성 검증에 실패했습니다.'
    };
  }

  return {
    ok: true,
    chunks: chunks,
    source: source
  };
}
function telegram_isVisibleElement(el) { if (!el || !el.isConnected) { return false; } if (el.closest('[hidden], [aria-hidden="true"], [inert]')) { return false; } const style = window.getComputedStyle(el); if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || style.pointerEvents === 'none') { return false; } const rect = el.getBoundingClientRect(); if (rect.width <= 0 || rect.height <= 0) { return false; } return (rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth);}function telegram_getVisibleComposerInputs() { return Array.from(document.querySelectorAll('div.input-message-input[contenteditable="true"]')).filter(telegram_isVisibleElement);}function telegram_getVisibleButtonsInScope(scope) { if (!scope || !scope.querySelectorAll) { return []; } return Array.from(scope.querySelectorAll(TELEGRAM_SEND_BUTTON_SELECTOR)).filter(telegram_isVisibleElement);}function telegram_findComposerScope(input) { if (!input || !input.isConnected) { return null; } let node = input.parentElement; while (node && node !== document.body) { if (telegram_getVisibleButtonsInScope(node).length > 0) { return node; } node = node.parentElement; } return (input.closest('main') || input.parentElement || document.body);}function telegram_getNearestSendButton(scope, input) { const buttons = telegram_getVisibleButtonsInScope(scope); if (!buttons.length) { return null; } if (!input) { return buttons[0]; } const inputRect = input.getBoundingClientRect(); const inputX = inputRect.left + inputRect.width / 2; const inputY = inputRect.top + inputRect.height / 2; return buttons.map(function(button) { const rect = button.getBoundingClientRect(); const buttonX = rect.left + rect.width / 2; const buttonY = rect.top + rect.height / 2; return { button: button, distance: Math.abs(buttonX - inputX) + Math.abs(buttonY - inputY) }; }).sort(function(a, b) { return a.distance - b.distance; })[0].button;}function telegram_getComposerInput() { const candidates = telegram_getVisibleComposerInputs(); if (!candidates.length) { return null; } const activeElement = document.activeElement; if (activeElement && candidates.includes(activeElement)) { return activeElement; } const pairedCandidates = candidates.filter(function(input) { const scope = telegram_findComposerScope(input); return !!telegram_getNearestSendButton(scope, input); }); const source = pairedCandidates.length ? pairedCandidates : candidates; return source.map(function(input) { const rect = input.getBoundingClientRect(); const scope = telegram_findComposerScope(input); const button = telegram_getNearestSendButton(scope, input); return { input: input, hasButton: !!button, bottom: rect.bottom, area: rect.width * rect.height }; }).sort(function(a, b) { if (a.hasButton !== b.hasButton) { return a.hasButton ? -1 : 1; } if (a.bottom !== b.bottom) { return b.bottom - a.bottom; } return b.area - a.area; })[0].input;}function telegram_getSendButton(scope, input) { return telegram_getNearestSendButton(scope, input);}function telegram_getCurrentChatKey() {
 return (
 String(location.pathname || '') +
 String(location.hash || '')
 );
}

function telegram_createTransferContext() {
 const chatKey =
 telegram_getCurrentChatKey();

 if (!location.hash || !chatKey) {
 return null;
 }

 const input =
 telegram_getComposerInput();

 if (!input) {
 return null;
 }

 const scope =
 telegram_findComposerScope(input);

 if (!scope) {
 return null;
 }

 return {
 chatKey: chatKey,
 input: input,
 scope: scope
 };
}

function telegram_isTransferChatCurrent(
 transferContext
) {
 if (
 !transferContext ||
 !transferContext.chatKey
 ) {
 return false;
 }

 return (
 telegram_getCurrentChatKey() ===
 transferContext.chatKey
 );
}

function telegram_refreshTransferContext(
 transferContext
) {
 if (
 !telegram_isTransferChatCurrent(
 transferContext
 )
 ) {
 return null;
 }

 const currentInput =
 telegram_getComposerInput();

 if (!currentInput) {
 return null;
 }

 const currentScope =
 telegram_findComposerScope(
 currentInput
 );

 if (!currentScope) {
 return null;
 }

 transferContext.input =
 currentInput;

 transferContext.scope =
 currentScope;

 return currentInput;
}

function telegram_isTransferContextCurrent(
 transferContext
) {
 return !!telegram_refreshTransferContext(
 transferContext
 );
}

function telegram_getTransferSendButton(
 transferContext
) {
 const input =
 telegram_refreshTransferContext(
 transferContext
 );

 if (!input) {
 return null;
 }

 return telegram_getSendButton(
 transferContext.scope,
 input
 );
}

function telegram_createTextFileName() {
  const now = new Date();

  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  return (
    'ai-response-' +
    yyyy +
    mm +
    dd +
    '-' +
    hh +
    mi +
    ss +
    '.txt'
  );
}

function telegram_createTextFile(text) {
  return new File(
    [text],
    telegram_createTextFileName(),
    {
      type: 'text/plain;charset=utf-8',
      lastModified: Date.now()
    }
  );
}

function telegram_getFileInputCandidates(transferContext) {
  const roots = [];

  if (
    transferContext &&
    transferContext.scope
  ) {
    roots.push(transferContext.scope);
  }

  roots.push(document);

  const found = [];
  const seen = new Set();

  roots.forEach(function(root) {
    if (!root || !root.querySelectorAll) {
      return;
    }

    Array.from(
      root.querySelectorAll(
        'input[type="file"]'
      )
    ).forEach(function(input) {
      if (
        !input ||
        !input.isConnected ||
        seen.has(input)
      ) {
        return;
      }

      seen.add(input);
      found.push(input);
    });
  });

  /*
   * 일반 파일을 받을 가능성이 높은 input 우선.
   * accept가 없는 input을 최우선으로 한다.
   */
  found.sort(function(a, b) {
    const acceptA =
      String(a.getAttribute('accept') || '');

    const acceptB =
      String(b.getAttribute('accept') || '');

    const score = function(accept) {
      if (!accept) return 0;

      if (
        accept.includes('text') ||
        accept.includes('*/*') ||
        accept.includes('application')
      ) {
        return 1;
      }

      return 2;
    };

    return score(acceptA) - score(acceptB);
  });

  return found;
}

function telegram_assignFileToInput(
  input,
  file
) {
  if (
    !input ||
    !input.isConnected ||
    !file
  ) {
    return false;
  }

  try {
    const dataTransfer =
      new DataTransfer();

    dataTransfer.items.add(file);

    const filesSetter =
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'files'
      )?.set;

    if (filesSetter) {
      filesSetter.call(
        input,
        dataTransfer.files
      );
    } else {
      input.files =
        dataTransfer.files;
    }

    input.dispatchEvent(
      new Event(
        'input',
        {
          bubbles: true
        }
      )
    );

    input.dispatchEvent(
      new Event(
        'change',
        {
          bubbles: true
        }
      )
    );

    return true;
  } catch (e) {
    return false;
  }
}

function telegram_getVisibleSendButtons() {
  return Array.from(
    document.querySelectorAll(
      TELEGRAM_SEND_BUTTON_SELECTOR
    )
  ).filter(
    telegram_isVisibleElement
  );
}

function telegram_getVisibleFilePopup() {
  const selectors = [
    '.popup-new-media',
    '.popup-send-photo'
  ];

  const candidates = [];

  selectors.forEach(function(selector) {
    document
      .querySelectorAll(selector)
      .forEach(function(node) {
        if (
          telegram_isVisibleElement(node) &&
          !candidates.includes(node)
        ) {
          candidates.push(node);
        }
      });
  });

  return candidates.length
    ? candidates[candidates.length - 1]
    : null;
}

function telegram_getFilePopupSendButton(
  popup
) {
  if (!popup) {
    return null;
  }

  const selectors = [
    'button.btn-primary.btn-color-primary',
    '.btn-primary.btn-color-primary'
  ];

  for (const selector of selectors) {
    const buttons =
      Array.from(
        popup.querySelectorAll(selector)
      );

    for (const button of buttons) {
      if (
        !(button instanceof HTMLElement) ||
        !telegram_isVisibleElement(button)
      ) {
        continue;
      }

      if (
        button.disabled ||
        button.getAttribute(
          'aria-disabled'
        ) === 'true'
      ) {
        continue;
      }

      return button;
    }
  }

  return null;
}

function telegram_isFilePopupBusy(
  popup
) {
  if (!popup) {
    return true;
  }

  const busySelectors = [
    '[aria-busy="true"]',
    '[role="progressbar"]',
    'progress',
    '.progress',
    '.progress-circle',
    '[class*="upload-progress"]',
    '[class*="progress-circle"]',
    '[class*="spinner"]'
  ];

  return busySelectors.some(
    function(selector) {
      return Array.from(
        popup.querySelectorAll(selector)
      ).some(
        telegram_isVisibleElement
      );
    }
  );
}

function telegram_collectFilePopupDiagnostics() {
  const popups =
    Array.from(
      document.querySelectorAll(
        '.popup-new-media, ' +
        '.popup-send-photo'
      )
    ).filter(
      telegram_isVisibleElement
    );

  const popup =
    popups.length
      ? popups[popups.length - 1]
      : null;

  const confirms =
    popup
      ? Array.from(
          popup.querySelectorAll(
            'button.btn-primary.btn-color-primary, ' +
            '.btn-primary.btn-color-primary'
          )
        ).filter(
          telegram_isVisibleElement
        )
      : [];

  return {
    popupCount: popups.length,
    confirmCount: confirms.length,
    busy:
      popup
        ? telegram_isFilePopupBusy(popup)
        : false,
    fileInputCount:
      document.querySelectorAll(
        'input[type="file"]'
      ).length
  };
}

function telegram_formatFilePopupDiagnostics(
  diag
) {
  return (
    '[058-14]\n' +
    'popup=' + diag.popupCount + '\n' +
    'confirm=' + diag.confirmCount + '\n' +
    'busy=' +
      (diag.busy ? 'YES' : 'NO') + '\n' +
    'fileInputs=' + diag.fileInputCount
  );
}

function telegram_getFileSendUi(
  previousButtons
) {
  void previousButtons;

  const popup =
    telegram_getVisibleFilePopup();

  const button =
    telegram_getFilePopupSendButton(
      popup
    );

  return popup && button
    ? {
        root: popup,
        button: button
      }
    : null;
}

function telegram_fileUiIsBusy(root) {
  return telegram_isFilePopupBusy(root);
}

async function telegram_waitForFileSendUi(
  transferContext,
  previousButtons,
  timeoutMs
) {
  const deadline =
    Date.now() + timeoutMs;

  let stableSince = 0;
  let stablePopup = null;
  let stableButton = null;

  while (Date.now() < deadline) {
    if (
      !telegram_isTransferChatCurrent(
        transferContext
      )
    ) {
      return {
        ok: false,
        changedChat: true,
        ui: null
      };
    }

    const popup =
      telegram_getVisibleFilePopup();

    const button =
      telegram_getFilePopupSendButton(
        popup
      );

    if (
      popup &&
      button &&
      !telegram_isFilePopupBusy(
        popup
      )
    ) {
      if (
        stablePopup !== popup ||
        stableButton !==
        button
      ) {
        stablePopup = popup;
        stableButton =
          button;

        stableSince =
          Date.now();
      }

      /*
       * 첨부 UI가 순간적으로 나타난 직후가 아니라
       * 500ms 이상 안정된 뒤 전송한다.
       */
      if (
        Date.now() -
        stableSince >=
        500
      ) {
        return {
          ok: true,
          changedChat: false,
          ui: {
            root: popup,
            button: button
          }
        };
      }
    } else {
      stablePopup = null;
      stableButton = null;
      stableSince = 0;
    }

    await sleep(150);
  }

  return {
    ok: false,
    changedChat:
      !telegram_isTransferChatCurrent(
        transferContext
      ),
    ui: null
  };
}

async function telegram_waitForFileSendCompletion(
  transferContext,
  fileUi,
  timeoutMs
) {
  const deadline =
    Date.now() + timeoutMs;

  let completedSince = 0;

  while (Date.now() < deadline) {
    if (
      !telegram_isTransferChatCurrent(
        transferContext
      )
    ) {
      return {
        ok: false,
        changedChat: true,
        uncertain: true
      };
    }

    /*
     * 첨부 dialog 또는 사용했던 send button이
     * DOM에서 사라지면 전송 완료로 본다.
     */
    const rootGone =
      !fileUi.root ||
      !fileUi.root.isConnected ||
      !telegram_isVisibleElement(
        fileUi.root
      );

    const buttonGone =
      !fileUi.button ||
      !fileUi.button.isConnected ||
      !telegram_isVisibleElement(
        fileUi.button
      );

    const currentPopup =
      telegram_getVisibleFilePopup();

    const replacementPopup =
      currentPopup &&
      currentPopup !== fileUi.root;

    if (
      (rootGone || buttonGone) &&
      !replacementPopup
    ) {
      if (!completedSince) {
        completedSince = Date.now();
      }

      if (
        Date.now() - completedSince >=
        300
      ) {
        return {
          ok: true,
          changedChat: false,
          uncertain: false
        };
      }
    } else {
      completedSince = 0;
    }

    await sleep(100);
  }

  return {
    ok: false,
    changedChat:
      !telegram_isTransferChatCurrent(
        transferContext
      ),
    uncertain: true
  };
}

async function telegram_sendTextFile(
  text,
  autoSend,
  transferContext
) {
  const file =
    telegram_createTextFile(text);

  const candidates =
    telegram_getFileInputCandidates(
      transferContext
    );

  if (!candidates.length) {
    return {
      ok: false,
      error:
        'Telegram 파일 첨부 입력을 찾을 수 없어요.'
    };
  }

  const previousButtons =
    telegram_getVisibleSendButtons();

  let attached = false;

  for (const input of candidates) {
    if (
      telegram_assignFileToInput(
        input,
        file
      )
    ) {
      /*
       * Telegram이 change 이벤트를 처리할 시간을 준다.
       */
      await sleep(250);

      const earlyUi =
        telegram_getFileSendUi(
          previousButtons
        );

      if (
        earlyUi ||
        (
          input.files &&
          input.files.length
        )
      ) {
        attached = true;
        break;
      }

      /*
       * Telegram이 input.files를 즉시 비우면서
       * 내부 상태로 가져가는 경우도 있으므로
       * 짧게 한 번 더 확인한다.
       */
      await sleep(350);

      if (
        telegram_getFileSendUi(
          previousButtons
        )
      ) {
        attached = true;
        break;
      }
    }
  }

  if (!attached) {
    return {
      ok: false,
      error:
        'Telegram에 .txt 파일을 첨부하지 못했어요.'
    };
  }

  const ready =
    await telegram_waitForFileSendUi(
      transferContext,
      previousButtons,
      12000
    );

  if (ready.changedChat) {
    return {
      ok: false,
      error:
        '파일 첨부 중 Telegram 채팅이 변경되어 중단했습니다.'
    };
  }

  if (!ready.ok) {
    const diag =
      telegram_collectFilePopupDiagnostics();

    return {
      ok: false,
      error:
        'Telegram 파일 첨부는 시작됐지만 전송 준비 완료를 확인하지 못했습니다.\n' +
        telegram_formatFilePopupDiagnostics(
          diag
        )
    };
  }

  if (!autoSend) {
    return {
      ok: true,
      pasted: true,
      sent: false,
      transferMode: 'file',
      fileName: file.name
    };
  }

  const finalPopup =
    telegram_getVisibleFilePopup();

  const finalButton =
    telegram_getFilePopupSendButton(
      finalPopup
    );

  if (
    !finalPopup ||
    !telegram_isVisibleElement(
      finalPopup
    ) ||
    !finalButton ||
    !telegram_isVisibleElement(
      finalButton
    ) ||
    finalButton.disabled ||
    finalButton.getAttribute(
      'aria-disabled'
    ) === 'true' ||
    telegram_isFilePopupBusy(
      finalPopup
    )
  ) {
    return {
      ok: false,
      error:
        'Telegram 파일 전송 버튼 상태가 변경되었습니다. 직접 전송해주세요.'
    };
  }

  /*
   * 파일 전송 버튼은 정확히 한 번만 클릭한다.
   */
  finalButton.click();

  const completion =
    await telegram_waitForFileSendCompletion(
      transferContext,
      {
        root: finalPopup,
        button: finalButton
      },
      12000
    );

  if (completion.ok) {
    return {
      ok: true,
      pasted: true,
      sent: true,
      transferMode: 'file',
      fileName: file.name
    };
  }

  if (completion.changedChat) {
    return {
      ok: false,
      error:
        '파일 전송 버튼은 한 번 클릭했지만 채팅이 변경되어 결과를 확인할 수 없습니다.'
    };
  }

  return {
    ok: false,
    error:
      '파일 전송 버튼은 한 번 클릭했지만 완료를 확인하지 못했습니다. 중복 방지를 위해 다시 전송하지 않았습니다.'
  };
}

function telegram_normalizeComposerVerificationText(text) {
 return normalizeBridgeText(text)
 .replace(/\u00a0/g, ' ')
 .replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, '')
 .replace(/[ \t]+\n/g, '\n')
 .replace(/\n+$/g, '');
}

function telegram_normalizeComposerText(text) {
 return telegram_normalizeComposerVerificationText(
 text
 );
}

function telegram_readComposerText(input) {
 if (!input) {
  return '';
 }

 return telegram_normalizeComposerText(
  typeof input.innerText === 'string'
  ? input.innerText
  : ''
 );
}

function telegram_getComparableTransferText(
 text
) {
 return normalizeBridgeText(text)
 .replace(/\u00a0/g, ' ')
 .replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, '')
 .replace(/\s+/g, ' ')
 .trim();
}

function telegram_readComparableTransferText(
 input
) {
 if (!input) {
  return '';
 }

 const rawText =
  typeof input.innerText === 'string'
  ? input.innerText
  : (
   typeof input.textContent === 'string'
   ? input.textContent
   : ''
  );

 return telegram_getComparableTransferText(
  rawText
 );
}

function telegram_getTransferAnchors(
 expectedText
) {
 const comparable =
  telegram_getComparableTransferText(
   expectedText
  );

 const anchorSize =
  Math.min(
   96,
   comparable.length
  );

 const middleStart =
  Math.max(
   0,
   Math.floor(
    (
     comparable.length -
     anchorSize
    ) / 2
   )
  );

 return {
  comparable: comparable,
  start:
   comparable.slice(
    0,
    anchorSize
   ),
  middle:
   comparable.slice(
    middleStart,
    middleStart +
    anchorSize
   ),
  end:
   comparable.slice(
    -anchorSize
   )
 };
}

function telegram_composerMatches(
 input,
 expectedText
) {
 if (
  !input ||
  !input.isConnected
 ) {
  return false;
 }

 const anchors =
  telegram_getTransferAnchors(
   expectedText
  );

 if (
  !anchors.comparable
 ) {
  return false;
 }

 const currentComparable =
  telegram_readComparableTransferText(
   input
  );

 if (!currentComparable) {
  return false;
 }

 const minimumLength =
  Math.floor(
   anchors.comparable.length *
   0.90
  );

 if (
  currentComparable.length <
  minimumLength
 ) {
  return false;
 }

 return (
  currentComparable.startsWith(
   anchors.start
  ) &&
  currentComparable.includes(
   anchors.middle
  ) &&
  currentComparable.endsWith(
   anchors.end
  )
 );
}

function telegram_getExactComposerText(text) {
 return telegram_normalizeComposerVerificationText(
 text
 );
}

function telegram_readComposerDomText(node) {
 if (!node) return '';

 if (node.nodeType === Node.TEXT_NODE) {
 return node.nodeValue || '';
 }

 if (node.nodeType !== Node.ELEMENT_NODE) {
 return '';
 }

 if (node.tagName === 'BR') {
 return '\n';
 }

 return Array.from(node.childNodes)
 .map(telegram_readComposerDomText)
 .join('');
}

function telegram_readComposerCandidates(input) {
 if (!input) {
 return {
 innerText: '',
 textContent: '',
 domWalker: ''
 };
 }

 return {
 innerText:
 telegram_normalizeComposerVerificationText(
 typeof input.innerText === 'string'
 ? input.innerText
 : ''
 ),
 textContent:
 telegram_normalizeComposerVerificationText(
 input.textContent || ''
 ),
 domWalker:
 telegram_normalizeComposerVerificationText(
 telegram_readComposerDomText(input)
 )
 };
}

function telegram_getExactComposerCandidate(
 input,
 expectedText
) {
 if (!input || !input.isConnected) {
 return null;
 }

 const expected =
 telegram_getExactComposerText(expectedText);
 const candidates =
 telegram_readComposerCandidates(input);

 for (const source of [
 'innerText',
 'textContent',
 'domWalker'
 ]) {
 if (candidates[source] === expected) {
 return {
 source: source,
 text: candidates[source],
 candidates: candidates
 };
 }
 }

 return null;
}

function telegram_composerIsEmpty(input) {
 const candidates =
 telegram_readComposerCandidates(input);

 return Object.values(candidates).every(
 function(value) {
 return value === '';
 }
 );
}

function telegram_composerExactlyMatches(
 input,
 expectedText
) {
 if (!input || !input.isConnected) {
 return false;
 }

 return !!telegram_getExactComposerCandidate(
 input,
 expectedText
 );
}

function telegram_findFirstMismatchIndex(a, b) {
 const limit = Math.min(a.length, b.length);

 for (let index = 0; index < limit; index += 1) {
 if (a.charAt(index) !== b.charAt(index)) {
 return index;
 }
 }

 return a.length === b.length ? -1 : limit;
}

async function telegram_fillComposerIncrementallyLegacy(
 transferContext,
 expectedText,
 chunkMeta
) {
 const expected =
 telegram_getExactComposerText(expectedText);

 if (!expected) {
 return {
 ok: false,
 error: '전송할 내용이 없어요.'
 };
 }

 let input =
 telegram_getTransferComposer(transferContext);

 if (!input) {
 return {
 ok: false,
 error: 'Telegram 입력창을 찾을 수 없어요.'
 };
 }

 if (telegram_readComposerText(input) !== '') {
 return {
 ok: false,
 residual: true,
 error:
 'Telegram 입력창에 기존 내용이 남아 있어 전송을 중단했습니다.'
 };
 }

 let stalledAttempts = 0;
 let verifiedLength = 0;

 while (true) {
 if (!telegram_isTransferChatCurrent(transferContext)) {
 return {
 ok: false,
 changedChat: true,
 error:
 '전송 중 Telegram 채팅이 변경되어 중단했습니다.'
 };
 }

 input = telegram_getTransferComposer(transferContext);

 if (!input) {
 return {
 ok: false,
 error: 'Telegram 입력창을 찾을 수 없어요.'
 };
 }

 let current = telegram_readComposerText(input);

 if (current === expected) {
 const stable =
 await telegram_waitForComposerExactStable(
 transferContext,
 expected,
 12000,
 600
 );

 if (stable.changedChat) {
 return {
 ok: false,
 changedChat: true,
 error:
 '전송 중 Telegram 채팅이 변경되어 중단했습니다.'
 };
 }

 if (!stable.ok) {
 return {
 ok: false,
 error:
 'Telegram 입력이 완전히 안정되지 않아 자동 전송을 중단했습니다.'
 };
 }

 return {
 ok: true,
 input: stable.input
 };
 }

 if (!expected.startsWith(current)) {
 const recovered =
 await telegram_waitForComposerPrefix(
 transferContext,
 expected,
 800,
 verifiedLength
 );

 if (recovered.changedChat) {
 return {
 ok: false,
 changedChat: true,
 error:
 '전송 중 Telegram 채팅이 변경되어 중단했습니다.'
 };
 }

 if (!recovered.ok) {
 return telegram_createComposerMismatchResult(
 expected,
 recovered.current,
 chunkMeta
 );
 }

 input = recovered.input;
 current = recovered.current;
 }

 verifiedLength = Math.max(
 verifiedLength,
 current.length
 );

 const beforeLength = current.length;
 const targetLength =
 telegram_getComposerSegmentEnd(
 expected,
 beforeLength
 );
 const segment = expected.slice(
 beforeLength,
 targetLength
 );

 const inserted =
 telegram_appendComposerText(
 input,
 segment
 );

 if (!inserted) {
 return {
 ok: false,
 error:
 'Telegram 입력을 삽입하지 못해 전송을 중단했습니다.'
 };
 }

 const progressDeadline = Date.now() + 1500;
 let progressed = false;

 while (Date.now() < progressDeadline) {
 if (!telegram_isTransferChatCurrent(transferContext)) {
 return {
 ok: false,
 changedChat: true,
 error:
 '전송 중 Telegram 채팅이 변경되어 중단했습니다.'
 };
 }

 input = telegram_getTransferComposer(transferContext);
 let updated = telegram_readComposerText(input);

 if (!expected.startsWith(updated)) {
 const recovered =
 await telegram_waitForComposerPrefix(
 transferContext,
 expected,
 800,
 beforeLength
 );

 if (recovered.changedChat) {
 return {
 ok: false,
 changedChat: true,
 error:
 '전송 중 Telegram 채팅이 변경되어 중단했습니다.'
 };
 }

 if (!recovered.ok) {
 return telegram_createComposerMismatchResult(
 expected,
 recovered.current,
 chunkMeta
 );
 }

 input = recovered.input;
 updated = recovered.current;
 }

 if (updated.length > beforeLength) {
 progressed = true;
 verifiedLength = Math.max(
 verifiedLength,
 updated.length
 );
 break;
 }

 await sleep(100);
 }

 if (progressed) {
 stalledAttempts = 0;
 } else {
 stalledAttempts += 1;

 if (stalledAttempts >= 3) {
 return {
 ok: false,
 residual: true,
 error:
 'Telegram 입력이 진행되지 않아 전송을 중단했습니다.'
 };
 }
 }
 }
}

function telegram_createComposerCandidateDiagnostic(
 expected,
 candidates,
 chunkMeta
) {
 const candidateDiagnostics = {};

 for (const source of [
 'innerText',
 'textContent',
 'domWalker'
 ]) {
 const candidate = candidates[source] || '';
 const mismatch =
 telegram_findFirstMismatchIndex(
 expected,
 candidate
 );

 candidateDiagnostics[source] = {
 length: candidate.length,
 firstMismatchIndex: mismatch,
 expectedCharCode:
 mismatch >= 0 && mismatch < expected.length
 ? expected.charCodeAt(mismatch)
 : null,
 candidateCharCode:
 mismatch >= 0 && mismatch < candidate.length
 ? candidate.charCodeAt(mismatch)
 : null
 };
 }

 const diagnostic = {
 build: CTB_RUNTIME_BUILD,
 chunkIndex: chunkMeta?.chunkIndex || null,
 chunkCount: chunkMeta?.chunkCount || null,
 expectedLength: expected.length,
 candidates: candidateDiagnostics,
 insertionMethod: 'single_native_paste'
 };

 console.warn(
 '[CTB Telegram composer verification]',
 diagnostic
 );

 return {
 ok: false,
 residual: true,
 diagnostic: diagnostic,
 error:
 'Telegram 입력 검증 실패 · inner ' +
 candidateDiagnostics.innerText.length +
 ' / text ' +
 candidateDiagnostics.textContent.length +
 ' / expected ' +
 expected.length
 };
}

async function telegram_fillComposerReliably(
 transferContext,
 expectedText,
 chunkMeta
) {
 const expected =
 telegram_getExactComposerText(expectedText);

 if (!expected) {
 return {
 ok: false,
 error: '전송할 내용이 없어요.'
 };
 }

 let input =
 telegram_getTransferComposer(transferContext);

 if (!input) {
 return {
 ok: false,
 error: 'Telegram 입력창을 찾을 수 없어요.'
 };
 }

 if (!telegram_composerIsEmpty(input)) {
 return {
 ok: false,
 residual: true,
 error:
 'Telegram 입력창에 기존 내용이 남아 있어 전송을 중단했습니다.'
 };
 }

 input.focus();

 if (!dispatchPasteText(input, expected)) {
 return {
 ok: false,
 error:
 'Telegram 입력창에 내용을 붙여넣지 못했습니다.'
 };
 }

 const deadline = Date.now() + 5000;
 let stableSince = 0;

 while (Date.now() < deadline) {
 if (!telegram_isTransferChatCurrent(transferContext)) {
 return {
 ok: false,
 changedChat: true,
 error:
 '전송 중 Telegram 채팅이 변경되어 중단했습니다.'
 };
 }

 input = telegram_getTransferComposer(transferContext);
 const exact =
 telegram_getExactComposerCandidate(
 input,
 expected
 );

 if (exact) {
 if (!stableSince) {
 stableSince = Date.now();
 }

 if (Date.now() - stableSince >= 400) {
 return {
 ok: true,
 input: input,
 candidateSource: exact.source
 };
 }
 } else {
 stableSince = 0;
 }

 await sleep(100);
 }

 return telegram_createComposerCandidateDiagnostic(
 expected,
 telegram_readComposerCandidates(input),
 chunkMeta
 );
}

function telegram_getTransferComposer(
 transferContext
) {
 return telegram_refreshTransferContext(
 transferContext
 );
}

async function telegram_waitForComposerMatch(
 transferContext,
 expectedText,
 timeoutMs
) {
 const deadline =
 Date.now() + timeoutMs;

 while (Date.now() < deadline) {
 if (
 !telegram_isTransferChatCurrent(
 transferContext
 )
 ) {
 return {
 ok: false,
 changedChat: true,
 input: null
 };
 }

 const input =
 telegram_getTransferComposer(
 transferContext
 );

 if (
 input &&
 telegram_composerMatches(
 input,
 expectedText
 )
 ) {
 return {
 ok: true,
 changedChat: false,
 input: input
 };
 }

 await sleep(250);
 }

 return {
 ok: false,
 changedChat:
 !telegram_isTransferChatCurrent(
 transferContext
 ),
 input:
 telegram_getTransferComposer(
 transferContext
 )
 };
}

async function telegram_waitForComposerExactStable(
 transferContext,
 expectedText,
 timeoutMs,
 stableMs
) {
 const deadline = Date.now() + timeoutMs;
 let stableSince = 0;

 while (Date.now() < deadline) {
 if (!telegram_isTransferChatCurrent(transferContext)) {
 return { ok: false, changedChat: true, input: null };
 }

 const input =
 telegram_getTransferComposer(transferContext);

 if (
 input &&
 telegram_composerExactlyMatches(input, expectedText)
 ) {
 if (!stableSince) stableSince = Date.now();

 if (Date.now() - stableSince >= stableMs) {
 return { ok: true, changedChat: false, input: input };
 }
 } else {
 stableSince = 0;
 }

 await sleep(100);
 }

 return {
 ok: false,
 changedChat:
 !telegram_isTransferChatCurrent(transferContext),
 input: telegram_getTransferComposer(transferContext)
 };
}

async function telegram_clearComposer(input) { if (!input || !input.isConnected) { return false; } input.focus(); document.execCommand('selectAll', false, null); document.execCommand('delete', false, null); input.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward', data: null })); await sleep(120); return (telegram_readComposerText(input) === '');}async function telegram_insertByPaste(input, text) { if (!input || !input.isConnected) { return false; } input.focus(); return dispatchPasteText(input, text);}async function telegram_insertByTextFallback(input, text) { if (!input || !input.isConnected) { return false; } const cleared = await telegram_clearComposer(input); if (!cleared) { return false; } input.focus(); const inserted = document.execCommand('insertText', false, text); input.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text })); return !!inserted;}async function telegram_waitForSendButton(
 transferContext,
 expectedText,
 timeoutMs
) {
 const deadline =
 Date.now() + timeoutMs;

 while (Date.now() < deadline) {
 if (
 !telegram_isTransferChatCurrent(
 transferContext
 )
 ) {
 return {
 ok: false,
 changedChat: true,
 button: null
 };
 }

 const input =
 telegram_getTransferComposer(
 transferContext
 );

 if (!input) {
 await sleep(250);
 continue;
 }

 if (
 !telegram_composerExactlyMatches(
 input,
 expectedText
 )
 ) {
 return {
 ok: false,
 changedChat: false,
 button: null
 };
 }

 const button =
 telegram_getTransferSendButton(
 transferContext
 );

 if (
 button &&
 button.isConnected &&
 telegram_isVisibleElement(button) &&
 !button.disabled &&
 button.getAttribute(
 'aria-disabled'
 ) !== 'true'
 ) {
 return {
 ok: true,
 changedChat: false,
 button: button
 };
 }

 await sleep(250);
 }

 return {
 ok: false,
 changedChat:
 !telegram_isTransferChatCurrent(
 transferContext
 ),
 button: null
 };
}

function telegram_readOutgoingMessageText(bubble) {
 if (!bubble) return '';

 const body = bubble.querySelector(
 '.message .text-content, ' +
 '.text-content, ' +
 '.message-text, ' +
 '[data-message-text], ' +
 '[class*="text-content"], ' +
 '.text'
 );
 const rawText = body
 ? (
 typeof body.innerText === 'string'
 ? body.innerText
 : body.textContent || ''
 )
 : telegram_cacheBubbleText(bubble);

 return telegram_getExactComposerText(rawText);
}

function telegram_getOutgoingBubbleEntries() {
 const root = telegram_findMessageRoot();

 if (!root) return [];

 return Array.from(
 root.querySelectorAll('.bubble')
 ).map(function(bubble, domIndex) {
 if (!telegram_cacheIsOutgoingBubble(bubble)) {
 return null;
 }

 const descriptor =
 telegram_cacheBubbleDescriptor(bubble, 'out');

 return {
 key: descriptor.key,
 order: descriptor.order,
 text: telegram_readOutgoingMessageText(bubble),
 domIndex: domIndex,
 bubble: bubble
 };
 }).filter(Boolean);
}

function telegram_captureOutgoingBaseline() {
 const entries = telegram_getOutgoingBubbleEntries();
 const numericOrders = entries
 .map(function(entry) {
 return entry.order;
 })
 .filter(function(order) {
 return typeof order === 'number';
 });
 const last = entries.length
 ? entries[entries.length - 1]
 : null;

 return {
 keys: new Set(
 entries.map(function(entry) {
 return entry.key;
 })
 ),
 nodes: new Set(
 entries.map(function(entry) {
 return entry.bubble;
 })
 ),
 maxNumericOrder: numericOrders.length
 ? Math.max(...numericOrders)
 : null,
 bubbleCount: entries.length,
 lastKey: last?.key || '',
 lastOrder:
 typeof last?.order === 'number'
 ? last.order
 : null,
 lastDomIndex: last?.domIndex ?? -1
 };
}

function telegram_findNewOutgoingBubble(baseline) {
 const entries = telegram_getOutgoingBubbleEntries();

 for (const entry of entries) {
 if (
 typeof entry.order === 'number' &&
 typeof baseline?.maxNumericOrder === 'number' &&
 entry.order > baseline.maxNumericOrder
 ) {
 return entry;
 }

 const hasStableKey =
 !!entry.key &&
 !entry.key.startsWith('out:text:');

 if (
 hasStableKey &&
 !baseline?.keys?.has(entry.key)
 ) {
 return entry;
 }

 if (
 entries.length >
 (baseline?.bubbleCount || 0) &&
 entry.domIndex >
 (baseline?.lastDomIndex ?? -1) &&
 !baseline?.nodes?.has(entry.bubble)
 ) {
 return entry;
 }
 }

 return null;
}

function telegram_createOutgoingTextDiagnostic(
 expectedText,
 outgoingText
) {
 const expected =
 telegram_getExactComposerText(expectedText);
 const outgoing =
 telegram_getExactComposerText(outgoingText);

 return {
 exactMatch: outgoing === expected,
 expectedLength: expected.length,
 outgoingReadLength: outgoing.length,
 firstMismatchIndex:
 telegram_findFirstMismatchIndex(
 expected,
 outgoing
 )
 };
}

async function telegram_waitForSendCompletion(
 transferContext,
 expectedText,
 timeoutMs,
 outgoingBaseline
) {
 const deadline =
 Date.now() + timeoutMs;

 let emptySince = 0;
 let sawEmpty = false;
 let sentBubble = null;

 while (Date.now() < deadline) {
 if (
 !telegram_isTransferChatCurrent(
 transferContext
 )
 ) {
 return {
 ok: false,
 changedChat: true,
 uncertain: true
 };
 }

 const input =
 telegram_getTransferComposer(
 transferContext
 );

 if (!input) {
 emptySince = 0;
 await sleep(100);
 continue;
 }

 if (telegram_composerIsEmpty(input)) {
 sawEmpty = true;

 if (!emptySince) {
 emptySince = Date.now();
 }

 const newOutgoing =
 telegram_findNewOutgoingBubble(
 outgoingBaseline
 );

 if (newOutgoing && !sentBubble) {
 const textDiagnostic =
 telegram_createOutgoingTextDiagnostic(
 expectedText,
 newOutgoing.text
 );

 if (!textDiagnostic.exactMatch) {
 console.warn(
 '[CTB Telegram outgoing text diagnostic]',
 textDiagnostic
 );
 }

 newOutgoing.textDiagnostic = textDiagnostic;
 }

 sentBubble = sentBubble || newOutgoing;

 if (
 sentBubble &&
 Date.now() - emptySince >= 700
 ) {
 return {
 ok: true,
 changedChat: false,
 uncertain: false,
 sentBubble: sentBubble
 };
 }
 } else {
 if (sawEmpty) {
 return {
 ok: false,
 changedChat: false,
 uncertain: true,
 residual: true
 };
 }

 emptySince = 0;
 }

 await sleep(100);
 }

 return {
 ok: false,
 changedChat:
 !telegram_isTransferChatCurrent(
 transferContext
 ),
 uncertain: true,
 residual:
 !telegram_composerIsEmpty(
 telegram_getTransferComposer(
 transferContext
 )
 ),
 outgoingFound: !!sentBubble
 };
}

async function telegram_sendMessage(
 text,
 autoSend,
 chunkMeta
) {
 if (telegram_sendMessage.__busy) {
 return {
 ok: false,
 error:
 'Telegram 전송이 이미 진행 중이에요.'
 };
 }

 telegram_sendMessage.__busy = true;

 try {
 const fileText =
 normalizeBridgeText(
 text
 );

 if (!fileText.trim()) {
 return {
 ok: false,
 error:
 '전송할 내용이 없어요.'
 };
 }

 const transferContext =
 telegram_createTransferContext();

 const input =
 transferContext
 ? transferContext.input
 : null;

 if (!input) {
 return {
 ok: false,
 error:
 'Telegram 입력창을 찾을 수 없어요.'
 };
 }

 if (!telegram_composerIsEmpty(input)) {
 return {
 ok: false,
 error:
 '이전 Telegram 전송 내용이 입력창에 남아 있어 다음 조각 전송을 중단했습니다.',
 residual: true
 };
 }

 const normalizedText =
 normalizeBridgeText(
 text
 );

 if (!normalizedText) {
 return {
 ok: false,
 error:
 '전송할 내용이 없어요.'
 };
 }

 const pasteResult =
 await telegram_fillComposerReliably(
 transferContext,
 normalizedText,
 chunkMeta
 );

 if (pasteResult.changedChat) {
 return {
 ok: false,
 error:
 '전송 중 Telegram 채팅이 변경되어 중단했습니다.'
 };
 }

 if (!pasteResult.ok) {
 return {
 ...pasteResult,
 ok: false,
 error:
 pasteResult.error ||
 '긴 코드 입력 완료를 확인하지 못했습니다. 입력된 내용은 지우지 않았습니다.',
 chunkIndex: chunkMeta?.chunkIndex,
 chunkCount: chunkMeta?.chunkCount
 };
 }

 if (!autoSend) {
 return {
 ok: true,
 pasted: true,
 sent: false
 };
 }

 const buttonResult =
 await telegram_waitForSendButton(
 transferContext,
 normalizedText,
 8000
 );

 if (buttonResult.changedChat) {
 return {
 ok: false,
 error:
 '전송 직전 Telegram 채팅이 변경되어 자동 전송을 중단했습니다.'
 };
 }

 if (!buttonResult.ok) {
 return {
 ok: false,
 error:
 '코드는 입력됐지만 Telegram 전송 버튼이 활성화되지 않았습니다. 직접 전송해주세요.'
 };
 }

 const finalInput =
 telegram_getTransferComposer(
 transferContext
 );

 if (
 !telegram_composerExactlyMatches(
 finalInput,
 normalizedText
 )
 ) {
 return {
 ok: false,
 error:
 'Telegram 입력이 완전히 안정되지 않아 자동 전송을 중단했습니다.'
 };
 }

 const button =
 buttonResult.button;

 const outgoingBaseline =
 telegram_captureOutgoingBaseline();

 if (
 !telegram_isTransferChatCurrent(
 transferContext
 ) ||
 !button ||
 !button.isConnected ||
 !telegram_isVisibleElement(button) ||
 button.disabled ||
 button.getAttribute(
 'aria-disabled'
 ) === 'true'
 ) {
 return {
 ok: false,
 error:
 'Telegram 전송 버튼 상태가 변경되었습니다. 직접 전송해주세요.'
 };
 }

 button.click();

 const completion =
 await telegram_waitForSendCompletion(
 transferContext,
 normalizedText,
 10000,
 outgoingBaseline
 );

 if (completion.ok) {
 return {
 ok: true,
 pasted: true,
 sent: true
 };
 }

 if (completion.changedChat) {
 return {
 ok: false,
 error:
 '전송 버튼은 한 번 클릭했지만 채팅이 변경되어 결과를 확인할 수 없습니다.'
 };
 }

 if (completion.residual) {
 return {
 ok: false,
 error:
 'Telegram 전송 후 일부 내용이 입력창에 남아 중단했습니다. 남은 내용은 삭제하지 않았습니다.',
 residual: true
 };
 }

 return {
 ok: false,
 error:
 'Telegram 전송 결과를 확인하지 못해 중단했습니다. 중복 전송 방지를 위해 다시 보내지 않았습니다.',
 chunkIndex: chunkMeta?.chunkIndex,
 chunkCount: chunkMeta?.chunkCount
 };
 } finally {
 telegram_sendMessage.__busy =
 false;
 }
}

async function telegram_sendTextChunks(
 text,
 autoSend
) {
 const splitResult =
 telegram_splitTextIntoChunks(text);
 const chunks = splitResult.chunks;

 if (!splitResult.ok || !chunks.length) {
 return {
 ok: false,
 error:
 splitResult.error ||
 '전송할 내용이 없어요.'
 };
 }

 if (!autoSend) {
 return telegram_sendMessage(
 splitResult.source,
 false,
 {
 chunkIndex: 1,
 chunkCount: 1
 }
 );
 }

 let result = null;

 for (
 let index = 0;
 index < chunks.length;
 index += 1
 ) {
 result =
 await telegram_sendMessage(
 chunks[index],
 true,
 {
 chunkIndex: index + 1,
 chunkCount: chunks.length
 }
 );

 if (!result?.ok) {
 return {
 ...result,
 chunkIndex: index + 1,
 chunkCount: chunks.length,
 error:
 'Telegram ' +
 (index + 1) +
 '/' +
 chunks.length +
 ' 전송 중단: ' +
 (result?.error || '전송 결과를 확인하지 못했습니다.')
 };
 }
 }

 return result;
}

async function ctbWaitForTelegramPrePasteTarget(
  readTarget,isAllowed
) {
  const deadline = Date.now() + 5000;

  do {
    if (!isAllowed()) return null;

    const target = readTarget();
    if (target) return target;

    if (Date.now() >= deadline) break;
    await sleep(400);
  } while (Date.now() < deadline);

  return null;
}

async function telegram_sendWholeTextOnce(
  text,
  autoSend,
  onBeforeSend
) {
  if (
    telegram_sendWholeTextOnce.__busy
  ) {
    return {
      ok: false,
      error:
        'Telegram 전송이 이미 진행 중이에요.'
    };
  }

  telegram_sendWholeTextOnce.__busy =
    true;

  try {
    const source =
      normalizeBridgeText(text);

    if (!source.trim()) {
      return {
        ok: false,
        error:
          '전송할 내용이 없어요.'
      };
    }

    const initialChatKey =
      telegram_getCurrentChatKey();

    const transferContext =
      autoSend === true && location.hash
        ? await ctbWaitForTelegramPrePasteTarget(
            telegram_createTransferContext,
            function() {
              return (
                !!location.hash &&
                telegram_getCurrentChatKey() === initialChatKey
              );
            }
          )
        : telegram_createTransferContext();

    if (
      !transferContext ||
      !telegram_isTransferChatCurrent(transferContext)
    ) {
      ctbTrace('telegram_preflight_failed',{
        reason:'context_missing_or_changed',
        hidden:document.hidden
      },true);

      return {
        ok: false,
        sent: false,
        sendAttempted: false,
        error: 'Telegram 입력창을 찾지 못했거나 채팅이 변경되었습니다.'
      };
    }

    let input =
      autoSend === true
        ? await ctbWaitForTelegramPrePasteTarget(
            function() {
              return telegram_refreshTransferContext(
                transferContext
              );
            },
            function() {
              return telegram_isTransferChatCurrent(
                transferContext
              );
            }
          )
        : telegram_refreshTransferContext(
            transferContext
          );

    if (!input) {
      ctbTrace('telegram_preflight_failed',{
        reason:'composer_missing',
        hidden:document.hidden
      },true);

      return {
        ok: false,
        error:
          'Telegram 입력창을 찾을 수 없어요.'
      };
    }

    /*
     * 기존 작성 중인 내용은 절대 지우지 않는다.
     */
    if (!telegram_composerIsEmpty(input)) {
      ctbTrace('telegram_preflight_failed',{
        reason:'composer_draft',
        hidden:document.hidden
      },true);

      return {
        ok:false,
        sent:false,
        pasted:false,
        sendAttempted:false,
        error:'Telegram 입력창에 기존 내용이 있어 전송하지 않았습니다.'
      };
    }

    if (telegram_getVisibleFilePopup()) {
      ctbTrace('telegram_preflight_failed',{
        reason:'attachment_popup',
        hidden:document.hidden
      },true);

      return {
        ok:false,
        sent:false,
        pasted:false,
        sendAttempted:false,
        error:'Telegram 첨부파일 작업이 진행 중입니다.'
      };
    }

    if (!telegram_isTransferChatCurrent(transferContext)) {
      return {
        ok: false,
        sent: false,
        sendAttempted: false,
        error: '붙여넣기 전 Telegram 채팅이 변경되었습니다.'
      };
    }

    input.focus();

    /*
     * 핵심:
     * 전체 원문을 딱 한 번만 paste.
     */
    const pasted =
      dispatchPasteText(
        input,
        source
      );

    if (!pasted) {
      return {
        ok: false,
        error:
          'Telegram에 전체 코드를 붙여넣지 못했습니다.'
      };
    }

    /*
     * Telegram DOM 표현을 원문과 exact 비교하지 않는다.
     * 붙여넣기 후 실제 입력 내용이 생겼는지만 확인한다.
     */
    const pasteDeadline =
      Date.now() + 5000;

    while (
      Date.now() < pasteDeadline
    ) {
      if (
        !telegram_isTransferChatCurrent(
          transferContext
        )
      ) {
        return {
          ok: false,
          error:
            '붙여넣는 중 Telegram 채팅이 변경되었습니다.'
        };
      }

      input =
        telegram_refreshTransferContext(
          transferContext
        );

      if (
        input &&
        telegram_readComposerText(
          input
        ).length > 0
      ) {
        break;
      }

      await sleep(100);
    }

    if (
      !input ||
      !telegram_readComposerText(
        input
      ).length
    ) {
      return {
        ok: false,
        error:
          'Telegram 입력창에 전체 코드가 들어오지 않았습니다.'
      };
    }

    if (!autoSend) {
      return {
        ok: true,
        pasted: true,
        sent: false
      };
    }

    /*
     * Send 버튼도 딱 한 번 클릭.
     * Telegram이 긴 메시지를 나누는 것은
     * Telegram 자체 동작에 맡긴다.
     */
    const buttonDeadline =
      Date.now() + 5000;

    let button = null;

    while (
      Date.now() < buttonDeadline
    ) {
      button =
        telegram_getTransferSendButton(
          transferContext
        );

      if (
        button &&
        button.isConnected &&
        telegram_isVisibleElement(
          button
        ) &&
        !button.disabled &&
        button.getAttribute(
          'aria-disabled'
        ) !== 'true'
      ) {
        break;
      }

      button = null;
      await sleep(100);
    }

    if (!button) {
      return {
        ok: false,
        error:
          'Telegram 전송 버튼을 찾을 수 없습니다.'
      };
    }

    const outgoingBaseline =
      telegram_captureOutgoingBaseline();

    if (
      !telegram_isTransferChatCurrent(transferContext) ||
      !button.isConnected ||
      button.disabled ||
      button.getAttribute('aria-disabled') === 'true'
    ) {
      return {
        ok: false,
        sent: false,
        sendAttempted: false,
        error: 'Telegram 전송 직전 상태가 변경되었습니다.'
      };
    }

    try {
      if (onBeforeSend) {
        const beforeInput = telegram_readComposerText(
          telegram_getTransferComposer(transferContext)
        );

        await onBeforeSend(outgoingBaseline);
        const afterInput =
          telegram_getTransferComposer(transferContext);

        if (
          !telegram_isTransferChatCurrent(transferContext) ||
          !afterInput ||
          !beforeInput ||
          telegram_readComposerText(afterInput) !== beforeInput ||
          !button.isConnected ||
          button.disabled ||
          button.getAttribute('aria-disabled') === 'true' ||
          telegram_getVisibleFilePopup()
        ) {
          return {
            ok:false,sent:false,sendAttempted:false,
            error:'Telegram 전송 직전 상태 변경'
          };
        }
      }
      button.click();

      const completion =
        await telegram_waitForSendCompletion(
          transferContext,
          source,
          15000,
          outgoingBaseline
        );

      if (completion?.ok === true) {
        return {
          ok: true,
          pasted: true,
          sent: true,
          singlePaste: true,
          singleSendClick: true,
          sendAttempted: true,
          confirmation: 'outgoing_message_observed'
        };
      }

      return {
        ok: false,
        pasted: true,
        sent: false,
        sendAttempted: true,
        uncertain: true,
        error: 'Telegram 발신 메시지를 확인하지 못했습니다. 자동 재전송하지 않습니다.'
      };
    } catch (error) {
      return {
        ok: false,
        sent: false,
        sendAttempted: true,
        uncertain: true,
        error: 'Telegram 전송 결과 불명확 · 자동 재전송 차단'
      };
    }
  } finally {
    telegram_sendWholeTextOnce.__busy =
      false;
  }
}

// ────────────────────────────────────────
// 사이트별 디스패처
// ────────────────────────────────────────
function getResponse() {
  if (SITE === 'claude')  return claude_getResponse();
  if (SITE === 'chatgpt') return chatgpt_getResponse();
  if (SITE === 'gemini')  return gemini_getResponse();
  return null;
}

function isStreaming() {
  if (SITE === 'claude')  return claude_isStreaming();
  if (SITE === 'chatgpt') return chatgpt_isStreaming();
  if (SITE === 'gemini')  return gemini_isStreaming();
  return false;
}

async function pasteToAI(text, autoSend) {
  if (SITE === 'claude')  return claude_pasteInput(text, autoSend);
  if (SITE === 'chatgpt') return chatgpt_pasteInput(text, autoSend);
  if (SITE === 'gemini')  return gemini_pasteInput(text, autoSend);
  return { ok: false, error: '지원하지 않는 사이트예요.' };
}

function getInputEl() {
  if (SITE === 'claude')  return claude_getInputEl();
  if (SITE === 'chatgpt') return chatgpt_getInputEl();
  if (SITE === 'gemini')  return gemini_getInputEl();
  return null;
}

// ────────────────────────────────────────
// 공통 모듈 (CSS, 드래그, 상태)
// ────────────────────────────────────────
const PANEL_STYLES = `
    .ctb-btn {
      display: block !important; width: 100% !important; padding: 9px 8px !important;
      border: none !important; border-radius: 7px !important; font-size: 10px !important; font-weight: 500 !important;
      cursor: pointer !important; margin-bottom: 5px !important;
      color: #fff !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
    }
    .ctb-btn:hover { opacity: 0.85; }
    .ctb-btn:active { opacity: 0.65; }
    .ctb-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    #ctb-deepseek-balance-row {
      display: flex !important;
      flex-direction: column !important;
      gap: 3px !important;
      width: 100% !important;
      margin-bottom: 5px !important;
      align-items: stretch !important;
    }
    #ctb-deepseek-current,
    #ctb-deepseek-usage {
      height: 22px !important;
      min-width: 0 !important;
      border: 1px solid #333366 !important;
      border-radius: 6px !important;
      background: #111122 !important;
      color: #facc15 !important;
      font-size: 9px !important;
      font-weight: 700 !important;
      line-height: 20px !important;
      text-align: center !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
    }
    #ctb-deepseek-current {
      flex: none !important;
      width: 100% !important;
      padding: 0 3px !important;
    }
    #ctb-deepseek-usage {
      flex: none !important;
      width: 100% !important;
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      padding: 0 2px !important;
    }
    .ctb-deepseek-arrow {
      width: 14px !important;
      height: 20px !important;
      border: none !important;
      background: transparent !important;
      color: #a78bfa !important;
      font-size: 10px !important;
      font-weight: 700 !important;
      line-height: 20px !important;
      padding: 0 !important;
      cursor: pointer !important;
      flex-shrink: 0 !important;
    }
    .ctb-deepseek-arrow:disabled {
      opacity: 0.25 !important;
      cursor: default !important;
    }
    #ctb-deepseek-usage-value {
      flex: 1 !important;
      min-width: 0 !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      text-align: center !important;
    }
    #ctb-deepseek-balance-row.ctb-deepseek-peak #ctb-deepseek-current,
    #ctb-deepseek-balance-row.ctb-deepseek-peak #ctb-deepseek-usage,
    #ctb-deepseek-balance-row.ctb-deepseek-peak #ctb-deepseek-usage-value {
      color: #f87171 !important;
    }
    #ctb-deepseek-balance-row.ctb-deepseek-peak #ctb-deepseek-current,
    #ctb-deepseek-balance-row.ctb-deepseek-peak #ctb-deepseek-usage {
      border-color: #7f1d1d !important;
      background: #2a1118 !important;
    }
    .ctb-tg { background: #2AABEE !important; }
    .ctb-cls { background: #a78bfa !important; }
    #ctb-ai-autosend-label, #ctb-ai-auto-return-label, #ctb-tg-autosend-label {
      display: flex !important; align-items: center !important; gap: 4px;
      margin-top: 2px; cursor: pointer; user-select: none;
    }
    #ctb-ai-autosend-label span, #ctb-ai-auto-return-label span, #ctb-tg-autosend-label span { font-size: 9px !important; color: #a0a0b0 !important; line-height: 1.2; }
    #ctb-autosend { width: 11px; height: 11px; accent-color: #2AABEE; cursor: pointer; flex-shrink: 0; }
    #ctb-mode-row {
      display: flex; gap: 4px; margin-bottom: 5px;
    }
    #ctb-tgmode-row {
      display: flex; gap: 4px; margin-bottom: 5px;
    }
    .ctb-mode-btn {
      flex: 1; padding: 3px 0; font-size: 9px; font-weight: 600;
      border: 1px solid #333355; border-radius: 5px;
      background: none; color: #555577; cursor: pointer; transition: all 0.15s;
    }
    .ctb-mode-btn:hover { border-color: #a78bfa; color: #a78bfa; }
    .ctb-mode-active { background: #2a2a55 !important; border-color: #a78bfa !important; color: #a78bfa !important; }
    #ctb-status { color: #a0a0b0 !important;
      margin-top: 6px; font-size: 9px; text-align: center;
      min-height: 12px; color: #a0a0b0; line-height: 1.3;
      word-break: keep-all; white-space: pre-wrap;
    }
    #ctb-status.ok  { color: #4ade80; }
    #ctb-status.err { color: #f87171; }
    .ctb-runtime-build {
      display: block;
      position: static;
      margin-top: 3px;
      font-size: 9px;
      line-height: 1.2;
      color: #cbd5e1;
      text-align: right;
      white-space: nowrap;
      pointer-events: none;
    }
    #ctb-report-job-list {
      margin-top: 5px;
      max-height: 150px;
      overflow-y: auto;
      font-size: 9px;
    }
    .ctb-report-job-row {
      padding: 4px 3px;
      border-top: 1px solid #333355;
      color: #cbd5e1;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    #ctb-token-counter {
      position: absolute; font-size: 10px; color: #888;
      pointer-events: none; z-index: 99998; background: transparent; transition: color 0.2s;
    }
    #ctb-token-counter.warn   { color: #f59e0b; }
    #ctb-token-counter.danger { color: #f87171; }
    /* AI 위젯 */
    #ctb-ai-panel { position:fixed !important; right:16px; bottom:120px;  z-index:99999 !important; background:#1a1a2e; border:1px solid #3a3a5c !important; border-radius:12px !important; padding:9px 10px !important; width:110px !important; box-shadow:0 4px 20px rgba(0,0,0,0.4) !important; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif !important; user-select:none !important; }
    #ctb-ai-title { display:flex; align-items:center; justify-content:space-between; margin-bottom:7px; cursor:grab; }
    #ctb-ai-title:active { cursor:grabbing; }
    #ctb-ai-title-text { font-size:10px; font-weight:600; color:#a78bfa; letter-spacing:0.5px; flex:1; text-align:center; }
    #ctb-ai-controls { display:flex; gap:2px; flex-shrink:0; }
    #ctb-ai-controls button { background:none; border:none; color:#555; font-size:11px; cursor:pointer; padding:0 3px; line-height:1; border-radius:3px; transition:color 0.15s; }
    #ctb-ai-controls button:hover { color:#a78bfa; }
    /* TG 위젯 */
    #ctb-tg-panel { position:fixed !important; right:16px; bottom:120px;  z-index:99999 !important; background:#1a1a2e !important; border:1px solid #3a3a5c !important; border-radius:12px !important; padding:9px 10px !important; width:110px !important; box-shadow:0 4px 20px rgba(0,0,0,0.4) !important; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif !important; user-select:none !important; }
    #ctb-tg-title { display:flex; align-items:center; justify-content:space-between; margin-bottom:7px; cursor:grab; }
    #ctb-tg-title:active { cursor:grabbing; }
    #ctb-tg-title-text { font-size:10px; font-weight:600; color:#a78bfa; letter-spacing:0.5px; flex:1; text-align:center; }
    #ctb-tg-controls { display:flex; gap:2px; flex-shrink:0; }
    #ctb-tg-controls button { background:none; border:none; color:#555; font-size:11px; cursor:pointer; padding:0 3px; line-height:1; border-radius:3px; transition:color 0.15s; }
    #ctb-tg-controls button:hover { color:#a78bfa; }
    .ctb-switch-btn {
      display:block; width:100%; padding:3px 0; margin-top:5px;
      font-size:11px; text-align:center; cursor:pointer;
      background:none; border:1px solid #3a3a5c; border-radius:5px;
      color:#555; transition:color 0.15s,border-color 0.15s;
    }
    .ctb-switch-btn:hover { color:#a78bfa; border-color:#a78bfa; }
    #ctb-ai-status-row {
      display: flex !important;
      align-items: flex-start !important;
      gap: 4px !important;
      width: 100% !important;
      min-width: 0 !important;
      margin-top: 6px !important;
    }

    #ctb-ai-status-row #ctb-status {
      flex: 1 1 0 !important;
      width: auto !important;
      min-width: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      text-align: left !important;
      font-size: 9px !important;
      line-height: 1.35 !important;
      white-space: normal !important;
      overflow-wrap: anywhere !important;
      text-overflow: clip !important;
      overflow: visible !important;
    }

    #ctb-ai-status-row #ctb-ai-auto-return-cancel {
      flex: 0 0 auto !important;
      width: auto !important;
      min-width: 30px !important;
      max-width: none !important;
      min-height: 23px !important;
      margin: 0 !important;
      padding: 3px 5px !important;
      border: 1px solid #55576a !important;
      border-radius: 5px !important;
      background: #292b3b !important;
      color: #bfc1d1 !important;
      font-size: 9px !important;
      font-weight: 500 !important;
      line-height: 15px !important;
      white-space: nowrap !important;
      overflow: visible !important;
      text-overflow: clip !important;
      cursor: pointer !important;
      box-sizing: border-box !important;
    }

    #ctb-ai-status-row #ctb-ai-auto-return-cancel:hover {
      background: #383b50 !important;
      border-color: #777b96 !important;
      color: #ffffff !important;
    }

    #ctb-ai-status-row #ctb-ai-auto-return-cancel:disabled {
      opacity: 0.45 !important;
      cursor: default !important;
    }
`;

function clampPanelPosition(panel, left, top) {
 const margin = 8;
 const panelWidth = panel && panel.offsetWidth ? panel.offsetWidth : 110;
 const panelHeight = panel && panel.offsetHeight ? panel.offsetHeight : 36;

 let nextLeft = Number(left);
 let nextTop = Number(top);

 if (!Number.isFinite(nextLeft)) nextLeft = margin;
 if (!Number.isFinite(nextTop)) nextTop = margin;

 const maxLeft = Math.max(margin, window.innerWidth - panelWidth - margin);
 const maxTop = Math.max(margin, window.innerHeight - panelHeight - margin);

 nextLeft = Math.min(Math.max(margin, nextLeft), maxLeft);
 nextTop = Math.min(Math.max(margin, nextTop), maxTop);

 return {
 left: Math.round(nextLeft),
 top: Math.round(nextTop)
 };
}

function applyPreferredPanelPosition(panel) {
  if (
    !panel ||
    !panel.isConnected
  ) {
    return;
  }

  if (
    getComputedStyle(panel)
      .display === 'none'
  ) {
    return;
  }

  const preferred =
    panel.__ctbPreferredPosition;

  if (
    !preferred ||
    !Number.isFinite(
      Number(preferred.left)
    ) ||
    !Number.isFinite(
      Number(preferred.top)
    )
  ) {
    return;
  }

  const clamped =
    clampPanelPosition(
      panel,
      preferred.left,
      preferred.top
    );

  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.left =
    clamped.left + 'px';
  panel.style.top =
    clamped.top + 'px';
}

let ctbPanelPositionTabId = 0;
let ctbPanelPositionTabPromise = null;

const ctbPanelPositionRevision =
  Object.create(null);

function ctbScopedPanelPositionKey(tabId,storageKey) {
  return 'ctb_gpt_saved_tab_' +
    tabId + '_' + storageKey;
}

function ctbResolvePositionTabId() {
  if (ctbPanelPositionTabId > 0) {
    return Promise.resolve(ctbPanelPositionTabId);
  }

  if (ctbPanelPositionTabPromise) {
    return ctbPanelPositionTabPromise;
  }

  ctbPanelPositionTabPromise =
    Promise.race([
      chrome.runtime.sendMessage({
        action:'ctbGetPanelTabId'
      }),
      new Promise((_,reject) => {
        setTimeout(() => {
          reject(Error('탭 ID 조회 시간 초과'));
        },5000);
      })
    ])
    .then(result => {
      const id = Number(result?.senderTabId);

      if (!Number.isInteger(id) || id <= 0) {
        throw Error('GPT 탭 ID 확인 실패');
      }

      ctbPanelPositionTabId = id;

      return id;
    })
    .finally(() => {
      ctbPanelPositionTabPromise = null;
    });

  return ctbPanelPositionTabPromise;
}

function ctbPanelPositionSessionKey(
  storageKey
) {
  return 'ctb_tab_position_' + storageKey;
}

function ctbPanelPersistentKey(storageKey) {
  return SITE === 'chatgpt'
    ? 'ctb_gpt_saved_' + storageKey
    : storageKey;
}

function ctbStorePanelPosition(storageKey,position) {
  if (!storageKey || !position) {
    return false;
  }

  const revision =
    (ctbPanelPositionRevision[storageKey] || 0) + 1;

  ctbPanelPositionRevision[storageKey] = revision;

  try {
    sessionStorage.setItem(
      ctbPanelPositionSessionKey(storageKey),
      JSON.stringify(position)
    );
  } catch {}

  if (SITE !== 'chatgpt') {
    chrome.storage.local.set({
      [storageKey]:position
    });
    return true;
  }

  ctbResolvePositionTabId()
    .then(tabId => {
      if (
        ctbPanelPositionRevision[storageKey] !== revision
      ) {
        return;
      }

      return chrome.storage.local.set({
        [ctbScopedPanelPositionKey(
          tabId,storageKey
        )]:position
      });
    })
    .catch(error => {
      console.warn(
        '[CTB] 탭별 패널 위치 저장 실패',
        error?.message || ''
      );
    });

  return true;
}

function ctbValidatePanelPosition(position) {
  if (
    !position ||
    !Number.isFinite(Number(position.left)) ||
    !Number.isFinite(Number(position.top))
  ) return null;

  return {
    left:Number(position.left),
    top:Number(position.top)
  };
}

function ctbReadSessionPanelPosition(storageKey) {
  try {
    return ctbValidatePanelPosition(
      JSON.parse(sessionStorage.getItem(
        ctbPanelPositionSessionKey(storageKey)
      ) || 'null')
    );
  } catch {
    return null;
  }
}

function ctbReadPanelPosition(storageKey,sharedPosition) {
  return ctbReadSessionPanelPosition(storageKey) ||
    ctbValidatePanelPosition(sharedPosition);
}

function savePanelPosition(
  panel,
  storageKey
) {
  if (
    !panel ||
    !storageKey ||
    !panel.isConnected
  ) {
    return;
  }

  if (
    getComputedStyle(panel)
      .display === 'none'
  ) {
    return;
  }

  const rect =
    panel.getBoundingClientRect();

  if (
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return;
  }

  const clamped =
    clampPanelPosition(
      panel,
      rect.left,
      rect.top
    );

  const preferred = {
    left: clamped.left,
    top: clamped.top
  };

  panel.__ctbPreferredPosition =
    preferred;

  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.left =
    preferred.left + 'px';
  panel.style.top =
    preferred.top + 'px';

  ctbStorePanelPosition(
    storageKey,
    preferred
  );
}

function applyStoredPanelPosition(
  panel,
  storageKey,
  pos
) {
  if (
    !panel ||
    !pos
  ) {
    return;
  }

  const left =
    Number(pos.left);

  const top =
    Number(pos.top);

  if (
    !Number.isFinite(left) ||
    !Number.isFinite(top)
  ) {
    return;
  }

  const preferred = {
    left: Math.round(left),
    top: Math.round(top)
  };

  panel.__ctbPreferredPosition =
    preferred;

  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.left =
    preferred.left + 'px';
  panel.style.top =
    preferred.top + 'px';

  requestAnimationFrame(function() {
    applyPreferredPanelPosition(
      panel
    );
  });
}

async function ctbRestoreScopedPanelPositions() {
  if (SITE !== 'chatgpt') return;

  const pairs = [
    ['ctb-ai-panel','widgetPos_ai'],
    ['ctb-tg-panel','widgetPos_tg']
  ];

  const tabId = await ctbResolvePositionTabId();

  const keys = pairs.map(pair =>
    ctbScopedPanelPositionKey(tabId,pair[1])
  );

  const data =
    await chrome.storage.local.get(keys);

  for (let i = 0; i < pairs.length; i++) {
    const [panelId,storageKey] = pairs[i];

    // 로딩 중 사용자가 이동한 위치를 덮지 않는다.
    if (
      ctbPanelPositionRevision[storageKey] ||
      ctbReadSessionPanelPosition(storageKey)
    ) {
      continue;
    }

    const panel =
      document.getElementById(panelId);

    if (!panel) continue;

    const position = data[keys[i]];

    if (
      position &&
      Number.isFinite(Number(position.left)) &&
      Number.isFinite(Number(position.top))
    ) {
      applyStoredPanelPosition(
        panel,storageKey,position
      );

      try {
        sessionStorage.setItem(
          ctbPanelPositionSessionKey(storageKey),
          JSON.stringify(position)
        );
      } catch {}
    }
  }
}

function normalizePanelUiState(state) {
  if (
    state === 'minimized' ||
    state === 'closed'
  ) {
    return state;
  }

  return 'normal';
}

function syncPanelDisplay(panel) {
  if (!panel) {
    return;
  }

  const routeVisible =
    panel.dataset.ctbRouteVisible ===
    'true';

  const uiState =
    normalizePanelUiState(
      panel.dataset.ctbUiState
    );

  if (
    !routeVisible ||
    uiState === 'closed'
  ) {
    panel.style.display = 'none';
    return;
  }

  panel.style.display =
    uiState === 'minimized'
      ? 'flex'
      : '';

  requestAnimationFrame(function() {
    applyPreferredPanelPosition(
      panel
    );
  });
}

function isSessionPanelUiState(storageKey) {
  return (
    SITE === 'chatgpt' &&
    (
      storageKey === 'widgetUiState_ai' ||
      storageKey === 'widgetUiState_tg'
    )
  );
}

function readPanelUiState(storageKey, storedState) {
  if (!isSessionPanelUiState(storageKey)) {
    return normalizePanelUiState(storedState);
  }

  try {
    const saved = sessionStorage.getItem(storageKey);

    if (saved !== null) {
      return normalizePanelUiState(saved);
    }
  } catch (error) {}

  const state = normalizePanelUiState(storedState);

  try {
    sessionStorage.setItem(storageKey, state);
  } catch (error) {}

  return state;
}

function persistPanelUiState(storageKey, state) {
  const nextState = normalizePanelUiState(state);

  if (isSessionPanelUiState(storageKey)) {
    try {
      sessionStorage.setItem(storageKey, nextState);
    } catch (error) {}
  }

  chrome.storage.local.set({
    [ctbPanelPersistentKey(storageKey)]: nextState
  }, function() {
    const error = chrome.runtime.lastError;
    if (error) {
      console.warn('[CTB] 패널 상태 영구 저장 실패', error.message);
    }
  });
}

function setPanelUiState(
  panel,
  storageKey,
  state,
  persist
) {
  if (!panel) {
    return;
  }

  const nextState =
    normalizePanelUiState(
      state
    );

  panel.dataset.ctbUiState =
    nextState;

  if (
    typeof panel.__ctbApplyVisualState ===
    'function'
  ) {
    panel.__ctbApplyVisualState(
      nextState
    );
  }

  syncPanelDisplay(
    panel
  );

  if (
    persist &&
    storageKey
  ) {
    persistPanelUiState(
      storageKey,
      nextState
    );
  }
}

function makeDraggable(
  panel,
  handleSelector,
  storageKey
) {
  const handle =
    panel.querySelector(
      handleSelector
    );

  if (!handle) {
    return;
  }

  let dragging = false;
  let dragX = 0;
  let dragY = 0;

  handle.addEventListener(
    'mousedown',
    function(e) {
      if (
        panel.dataset.ctbUiState ===
        'minimized'
      ) {
        return;
      }

      dragging = true;

      const rect =
        panel.getBoundingClientRect();

      dragX =
        e.clientX - rect.left;

      dragY =
        e.clientY - rect.top;

      panel.style.right = 'auto';
      panel.style.bottom = 'auto';

      e.preventDefault();
    }
  );

  document.addEventListener(
    'mousemove',
    function(e) {
      if (!dragging) {
        return;
      }

      const clamped =
        clampPanelPosition(
          panel,
          e.clientX - dragX,
          e.clientY - dragY
        );

      panel.style.left =
        clamped.left + 'px';

      panel.style.top =
        clamped.top + 'px';
    }
  );

  document.addEventListener(
    'mouseup',
    function() {
      if (!dragging) {
        return;
      }

      dragging = false;

      savePanelPosition(
        panel,
        storageKey
      );
    }
  );

  window.addEventListener(
    'resize',
    function() {
      requestAnimationFrame(
        function() {
          applyPreferredPanelPosition(
            panel
          );
        }
      );
    }
  );
}

function copyPanelPosition(
  fromPanel,
  toPanel,
  storageKey
) {
  if (
    !fromPanel ||
    !toPanel ||
    fromPanel === toPanel
  ) {
    return;
  }

  const rect =
    fromPanel.getBoundingClientRect();

  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top)
  ) {
    return;
  }

  const preferred = {
    left: Math.round(rect.left),
    top: Math.round(rect.top)
  };

  toPanel.__ctbPreferredPosition =
    preferred;

  toPanel.style.right = 'auto';
  toPanel.style.bottom = 'auto';
  toPanel.style.left =
    preferred.left + 'px';
  toPanel.style.top =
    preferred.top + 'px';

  if (storageKey) {
    ctbStorePanelPosition(
      storageKey,
      preferred
    );
  }

  requestAnimationFrame(function() {
    applyPreferredPanelPosition(
      toPanel
    );
  });
}

function setPanelStatus(statusEl, msg, type = '') {
  statusEl.textContent = msg;
  statusEl.className = type;
}
function setPanelBtnsDisabled(btns, v) {
  btns.forEach(b => { if (b) b.disabled = v; });
}

function getBridgeRefreshHandlers() {
  window.__ctbRefreshHandlers = window.__ctbRefreshHandlers || {};
  return window.__ctbRefreshHandlers;
}

function registerBridgeRefreshHandler(key, handler) {
  if (!key || typeof handler !== 'function') return;
  getBridgeRefreshHandlers()[key] = handler;
}

function runBridgeRefreshHandler(key,done) {
  const handler = getBridgeRefreshHandlers()[key];
  let finished = false;

  const finish = function(ok) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    if (typeof done === 'function') {
      done(ok === true);
    }
  };

  const timeout = setTimeout(() => {
    finish(false);
  },8000);

  try {
    if (typeof handler !== 'function') {
      finish(false);
      return;
    }
    handler(finish);
  } catch {
    finish(false);
  }
}

function ctbRecoverPanelAfterRefresh(
  setStatus,finish
) {
  if (SITE !== 'chatgpt' && SITE !== 'telegram') {
    finish(true);
    return;
  }

  setStatus('↺ 자동화 연결 및 감시 확인 중');

  let responseExpired = false;
  const responseTimeout = setTimeout(() => {
    responseExpired = true;
    finish(false,'⚠️ 자동화 복구 응답 시간 초과');
  },20000);

  chrome.runtime.sendMessage({
    action:'ctbRecoverPanelAutomation',
    chatKey:SITE === 'telegram'
      ? telegram_getCurrentChatKey()
      : ''
  },function(result) {
    clearTimeout(responseTimeout);

    const error = chrome.runtime.lastError;

    if (responseExpired) return;

    if (error || !result?.ok) {
      finish(false,'⚠️ 자동화 복구 확인 실패');
      return;
    }

    if (
      result.state === 'review' &&
      result.acknowledge &&
      window.confirm(
        'Telegram에서 해당 작업이 종료됐거나 실행되지 않았음을 확인하셨나요?\n\n' +
        '확인을 누르면 오류 예약만 종료합니다.\n' +
        '기존 메시지는 다시 전송하지 않습니다.\n' +
        '새 RUN은 수동 버튼으로 시작하세요.'
      )
    ) {
      chrome.runtime.sendMessage({
        action:'ctbAcknowledgePanelError',
        chatKey:SITE === 'telegram'
          ? telegram_getCurrentChatKey() : '',
        routeId:result.routeId,
        updatedAt:result.updatedAt
      },function(ack) {
        const ackError = chrome.runtime.lastError;

        if (ackError || !ack?.ok) {
          finish(false,'⚠️ 오류 예약 종료 실패');
          return;
        }

        setStatus(
          '↺ 오류 예약 종료 · 새 RUN 수동 시작',
          'ok'
        );

        finish(true,undefined,'acknowledged');
      });

      return;
    }

    const views = {
      recovered:'↺ 자동화 감시 확인 완료',
      waiting:'↺ 연결 재확인 · 감시 복원 대기',
      review:'⚠️ 전송 결과 확인 필요',
      idle:'↺ 패널 새로고침 완료'
    };

    setStatus(
      views[result.state] || views.waiting,
      result.state === 'review' ? 'err' : 'ok'
    );

    finish(true,undefined,result.state);
  });
}

let ctbLiveTabRefreshBusy = false;
let ctbLiveTabRefreshPending = false;

function ctbRefreshLiveAiTabs() {
  if (SITE !== 'telegram') return;

  if (ctbLiveTabRefreshBusy) {
    ctbLiveTabRefreshPending = true;
    return;
  }

  ctbLiveTabRefreshBusy = true;

  const finish = function() {
    ctbLiveTabRefreshBusy = false;

    if (ctbLiveTabRefreshPending) {
      ctbLiveTabRefreshPending = false;
      ctbRefreshLiveAiTabs();
    }
  };

  try {
    runBridgeRefreshHandler(
      'aiSource',
      function() {
        try {
          runBridgeRefreshHandler(
            'tgTarget',
            finish
          );
        } catch {
          finish();
        }
      }
    );
  } catch {
    finish();
  }
}

function isBridgeAIPage() {
  return SITE === 'chatgpt' || SITE === 'claude' || SITE === 'gemini';
}

function syncBridgeTargetPickerVisibility() {
  var isAIPage = isBridgeAIPage();
  var currentTitle = document.title || SITE_NAME || '현재 AI 탭';

  var aiSourceSelect = document.getElementById('ctb-ai-source-select');
  var aiCurrentTabLabel = document.getElementById('ctb-ai-current-tab-label');

  var tgAiSelect = document.getElementById('ctb-ai-select');
  var tgCurrentTabLabel = document.getElementById('ctb-tg-current-tab-label');

  if (isAIPage) {
    if (aiSourceSelect) aiSourceSelect.style.display = 'none';
    if (aiCurrentTabLabel) {
      aiCurrentTabLabel.style.display = 'block';
      aiCurrentTabLabel.textContent = currentTitle;
      aiCurrentTabLabel.title = currentTitle;
    }
    if (tgAiSelect) tgAiSelect.style.display = 'none';
    if (tgCurrentTabLabel) {
      tgCurrentTabLabel.style.display = 'block';
      tgCurrentTabLabel.textContent = currentTitle;
      tgCurrentTabLabel.title = currentTitle;
    }
    return;
  }

  if (aiSourceSelect) aiSourceSelect.style.display = '';
  if (aiCurrentTabLabel) {
    aiCurrentTabLabel.style.display = 'none';
    aiCurrentTabLabel.textContent = '';
    aiCurrentTabLabel.title = '';
  }
  if (tgAiSelect) tgAiSelect.style.display = '';
  if (tgCurrentTabLabel) {
    tgCurrentTabLabel.style.display = 'none';
    tgCurrentTabLabel.textContent = '';
    tgCurrentTabLabel.title = '';
  }
}


// ────────────────────────────────────────
// AI 위젯 (AI→TG 전용)
// ────────────────────────────────────────
function normalizeAutoReturnConversationUrl(value) {
  try {
    const url = new URL(value);
    return url.origin + url.pathname;
  } catch (error) {
    return '';
  }
}

function ctbGetAutomationHealth(route, now, local) {
  const status = route?.status || '';
  const phase = route?.phase || '';

  const lastHealthyAt = Math.max(
    Number(route?.lastHealthyAt || 0),
    phase === 'telegram_watch_ok'
      ? Number(route?.diagnosticAt || 0)
      : 0
  );

  const result = (text, issue = '', last = 0) => ({
    text,
    issue,
    lastHealthyAt: last
  });

  if (status==='awaiting_gpt' &&
      phase==='waiting_gpt_response' &&
      Number(route.gptRecoveryMisses)>=10) {
    return result(
      '완료보고 식별 실패 · 자동 감시 일시정지 · 패널 복구 필요',
      'chain_watch_stale'
    );
  }
  if (status === 'ambiguous') {
    return result(
      '전송 결과 불명확 · 사용자 확인 필요',
      'ambiguous'
    );
  }

  if (status === 'delivery_failed') {
    return result(
      'GPT 자동전달 실패 · 사용자 확인 필요',
      'delivery_failed'
    );
  }

  if (
    status === 'awaiting_gpt' &&
    phase === 'chain_dispatch_failed'
  ) {
    return result(
      '후속 Telegram 전송 실패 · 사용자 확인 필요',
      'chain_dispatch_failed'
    );
  }

  const telegramWaiting = [
    'awaiting_job',
    'awaiting_result',
    'collecting_result'
  ].includes(status);

  if (telegramWaiting) {
    const reference =
      lastHealthyAt ||
      Number(route.createdAt || route.updatedAt || now);

    const stale = now - reference >= 120000;

    if (stale) {
      return result(
        'Codex 응답 대기 · 감시 미확인',
        '',
        lastHealthyAt
      );
    }

    if (phase === 'telegram_watch_failed') {
      return result(
        'Telegram 감시 일시 확인 불가',
        '',
        lastHealthyAt
      );
    }

    if (status === 'awaiting_job') {
      return result(
        'Codex Job 연결 대기 · 다음 RUN 전송 가능',
        '',
        lastHealthyAt
      );
    }

    return result(
      status === 'collecting_result'
        ? '완료보고 수집 중'
        : 'Codex 완료보고 대기 · 다음 RUN 전송 가능',
      '',
      lastHealthyAt
    );
  }

  if (
    ['sending','delivering','chain_dispatching']
      .includes(status)
  ) {
    const reference =
      Number(route.updatedAt || route.createdAt || now);

    if (now - reference >= 120000) {
      return result(
        '전송 진행 상태 확인 필요',
        'transfer_stale'
      );
    }

    return result(
      status === 'delivering'
        ? 'GPT 자동전달 중'
        : 'Telegram 전송 중'
    );
  }

  if (status === 'awaiting_gpt') {
    if (local.streaming) {
      return result(
        'GPT 응답 생성 중',
        '',
        local.lastHealthyAt
      );
    }

    if (
      !local.chainActive &&
      now - Number(route.updatedAt || now) >= 120000
    ) {
      return result(
        'GPT 연속 감시 복원 확인 필요',
        'chain_watch_stale'
      );
    }

    return result(
      local.chainActive
        ? '다음 실행 지침 감시 중'
        : 'GPT 감시 복원 대기 중',
      '',
      local.lastHealthyAt
    );
  }

  if (local.streaming) {
    return result(
      'GPT 응답 생성 중',
      '',
      local.lastHealthyAt
    );
  }

  return result(
    local.ready
      ? '정상 감시 중'
      : 'GPT 입력창 확인 대기 중',
    '',
    local.lastHealthyAt
  );
}

function ctbAutomationCountdown(ms) {
  const seconds = Math.max(0,Math.ceil(ms / 1000));

  return String(Math.floor(seconds / 60)).padStart(2,'0') +
    ':' +
    String(seconds % 60).padStart(2,'0');
}

function getAutoReturnRouteStatusView(status) {
  const views = {
    sending: ['⏳ Telegram 전송 중', ''],
    awaiting_job: ['⏳ GPT 회신 예약 · Job 연결 대기', ''],
    awaiting_result: ['⏳ Codex 완료보고 대기 중', ''],
    collecting_result: ['⏳ 완료보고 수집 중...', ''],
    delivering: ['⏳ GPT 자동전송 중', ''],
    awaiting_gpt: ['⏳ GPT 다음 작업 확인 중', ''],
    chain_dispatching: ['⏳ 다음 작업 Telegram 전송 중', ''],
    chain_stopped: ['✅ 연속 자동작업 종료', 'ok'],
    delivered: ['✅ GPT 전송 버튼 클릭 완료', 'ok'],
    ambiguous: ['⚠️ 자동전송 확인 필요', 'err'],
    delivery_failed: ['❌ GPT 자동전달 실패', 'err'],
    cancelled: ['✅ 자동전달 취소됨', 'ok']
  };
  return views[status] || null;
}


const errors12='연결 설정 중복 원본 복사 입력 시간 저장 스캔 Telegram 전송'.split(' ')
function note12(e,url=location.href){
 try{
 const i=errors12.findIndex(k=>String(e).includes(k))
 sessionStorage['tg12e'+telegram_cacheHashText(new URL(url).pathname)]=i<0?10:i
 }catch{}
}
// AI-TG 011-44. Shared by the isolated content script, worker and VM controller.
function makeDirectKit44(){
  const id=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  const validId=s=>typeof s==='string'&&id.test(s);
  const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
  const job=s=>typeof s==='string'&&/^J-[0-9]{4,12}$/.test(s);
  const project=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(s);
  function room(href){
    const s=String(href||'').match(/^https:\/\/chatgpt\.com\/(?:g\/[^/?#]+\/)?c\/([a-f0-9-]+)\/?$/);
    return s&&validId(s[1])?s[1]:'';
  }
  const size=s=>new TextEncoder().encode(s).length;
  // The title is user text. Only the private transport needs a short token.
  function parse(s){
    if(typeof s!=='string'||!s.isWellFormed()||size(s)>120000)return null;
    const lines=s.replace(/\r\n?/g,'\n').trim().split('\n');
    if(lines.shift()?.trim()!=='/run'||lines.at(-1)?.trim()!=='실행해')return null;
    // Header settings are assertions only. Never pass them as job overrides.
    const expected={};
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      if(/^\s*(?:\/(?:run2?|auto2?|fullauto2?)(?:\s|$)|REQUEST_ID\s*:)/i.test(line))return null;
      if(!/^\s*CODEX_(MODEL|SPEED)\s*:/i.test(line))continue;
      const m=/^\s*CODEX_(MODEL|SPEED)\s*:\s*(\S+)\s*$/.exec(line);
      if(!m||i>4||expected[m[1]]||
          !(m[1]==='MODEL'?/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/:/^(low|medium|high)$/).test(m[2]))return null;
      expected[m[1]]=m[2];
      lines[i]='';
    }
    if(!lines.slice(0,-1).some(x=>x.trim()))return null;
    // Only the header can supply the stage, never an example in the body.
    const header=lines.find(line=>line.trim() &&
      !/^\s*(?:프로젝트|project)\s*[:：=]\s*[\w.-]+\s*$/i.test(line));
    const label=/^\s*\[([^\]\n]+)\]/.exec(header||'')?.[1]?.trim();
    const stage=/^[a-zA-Z0-9-]{1,40}$/.test(label||'')?label:'RUN';
    return {stage,prompt:lines.join('\n'),expected};
  }
  function normalizeReply(s){
    return typeof s==='string'?s.replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ')
      .replace(/\u200b/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n+$/g,''):s;
  }
  function report(s){
    return typeof s==='string'&&s.isWellFormed()&&!!s.trim()&&size(s)<=120000&&!s.includes('\0');
  }

  const binding=b=>b&&validId(b.room)&&validId(b.aid)&&validId(b.uid)&&b.uid!==b.aid&&
    validId(b.epoch)&&hex(b.hash)&&project(b.project)&&typeof b.stage==='string'&&
    /^[A-Za-z0-9-]{1,40}$/.test(b.stage);
  const fields=['room','uid','aid','epoch','hash','stage','project'];
  const equal=(a,b)=>!!binding(a)&&!!binding(b)&&fields.every(k=>a[k]===b[k]);
  const route=b=>Object.fromEntries(fields.map(k=>[k,b[k]]));
  const eligible=(s,b)=>s?.on===true&&binding(b)&&s.epoch===b.epoch&&s.room===b.room&&
    (validId(s.base)?s.base!==b.aid:s.seen!==b.uid)&&
    (!s.pending||equal(s.pending,b))&&!s.hold;
  const key=room=>'ctb.direct44.'+room;
  return {validId,hex,room,job,project,size,normalizeReply,report,parse,binding,equal,route,eligible,key};
}
// Direct return compares the text before sending only.
function makeTurnCheck44(kit){
  const hidden='[hidden],[aria-hidden="true"],[inert],[aria-busy="true"],[data-truncated="true"],[data-markdown-copy="exclude"]';
  const belongs=(turn,n)=>n===turn||turn.contains(n);
  const after=(a,b)=>{const x=a.compareDocumentPosition(b);return !(x&1)&&!!(x&4)&&!a.contains(b)&&!b.contains(a)};
  function idOf(entry){
    if(!entry?.message||!entry.turn||!belongs(entry.turn,entry.message))return '';
    const candidates=new Set();
    for(const n of [entry.message,entry.turn]){
      const d=n.getAttribute('data-message-id');
      if(d){if(!kit.validId(d))return '';candidates.add(d)}
      const key=n.getAttribute('data-chatgpt-search-unit-key');
      if(key?.endsWith(':user')&&kit.validId(key.slice(0,-5)))candidates.add(key.slice(0,-5));
    }
    if(candidates.size===0){
      const k=entry.turn.getAttribute('data-turn-key');
      if(kit.validId(k))candidates.add(k);
    }
    return candidates.size===1?[...candidates][0]:'';
  }
  const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
  const visible=n=>n.isConnected&&!n.closest(hidden)&&getComputedStyle(n).display!=='none'&&
    getComputedStyle(n).visibility!=='hidden'&&n.getClientRects().length>0;
  return {idOf,hash,visible,after};
}
// 011-50. Read only the sidebar. No conversation body, search snippets or message text.
function sidebarReader50(doc,win,kit){
  const scope='nav,[role="navigation"],#stage-slideover-sidebar,#sidebar,[data-testid="sidebar"],aside';
  const menu='button[aria-haspopup="menu"],[role=button][aria-haspopup="menu"],button[data-testid*="options"],button[aria-label*="옵션"],button[aria-label*="options" i]';
  const all=(n,s)=>Array.from(n.querySelectorAll(s));
  const label=s=>String(s||'').normalize('NFC').replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
  const norm=s=>label(s).toLowerCase().replace(/\s+/g,'');
  const exactPin=s=>/^(고정됨|고정|고정된채팅|고정한채팅|고정된대화|pinned|pinnedchat|pinnedchats)$/.test(norm(s));
  const recent=s=>/^(최근|최근항목|최근채팅|내채팅|recents?|recentchats|yourchats)$/.test(norm(s));
  function snapshot(){
    const found=new Map();
    const parents=new Map();
    for(const a of all(doc,'a[href]')){
      const side=a.closest(scope);
      if(!side||side.closest('main,article,[data-message-author-role]')||a.closest('main,article,[data-message-author-role],[role=dialog],[role=menu],template'))continue;
      const url=a.origin+a.pathname,room=kit.room(url);
      if(!room||a.origin!==win.location.origin||a.username||a.password)continue;
      let row=a;
      while(row.parentElement&&row.parentElement!==doc.body&&!row.parentElement.matches(scope)&&all(row.parentElement,'a[href]').length===1)row=row.parentElement;
      const section=a.closest('section');
      const hasMenu=!!row.querySelector(menu);
      const dir=a.querySelector('[dir=auto]')||a.querySelector('.truncate');
      if(!dir&&!hasMenu&&!a.matches('[data-sidebar-item],[data-testid^=history-item]'))continue;
      const title=label(dir?.textContent||a.getAttribute('title')||a.textContent).slice(0,180);
      if(!title)continue;
      const marker=all(row,'span,svg title,[title],[aria-label],[data-testid],[data-pinned],[data-is-pinned],.sr-only').some(n=>
        !a.contains(n)&&(exactPin(n.textContent)||exactPin(n.getAttribute('title'))||exactPin(n.getAttribute('aria-label'))||
        /^(pinned|pinned-chat|pin-indicator)$/.test(n.getAttribute('data-testid')||'')||n.matches('[data-is-pinned=true],[data-pinned=true]')));
      const explicit=!!a.closest('[data-pinned=true],[data-is-pinned=true],[data-testid=pinned-chats]')||
        !!row.querySelector('[data-pinned=true],[data-is-pinned=true],[aria-label="Pinned"],[aria-label="고정됨"]');
      let kind='';
      if(section){
        if(!parents.has(section)){
          const texts=all(section,'h1,h2,h3,h4,h5,h6,[role=heading],header,button,[role=button]').filter(n=>!n.closest('a[href]')&&n.closest('section')===section).map(n=>n.getAttribute('aria-label')||n.textContent);
          parents.set(section,texts.some(recent)?'recent':texts.some(exactPin)?'pin':'');
        }
        kind=parents.get(section);
      }
      const pin=marker||explicit||kind==='pin';
      if(found.has(room)&&!pin)continue;
      found.set(room,{node:a,title,room,url,pin,kind});
    }
    return [...found.values()];
  }
  function scrollBox(item){
    for(let n=item?.node?.parentElement;n&&n!==doc.documentElement&&n!==doc.body;n=n.parentElement){
      if(n.clientHeight>0&&n.scrollHeight>n.clientHeight+8&&/(auto|scroll)/.test(win.getComputedStyle(n).overflowY))return n;
    }
  }
  const simple=({title,url,pin})=>({title,url,pin});
  let last=null;
  async function read(m,quiet){
    const first=snapshot();
    if(!first.length)return {code:'NO_SIDE'};
    const current=first.filter(r=>r.kind==='recent'&&!r.pin);
    const recents=(current.length?current:first.filter(r=>!r.pin));
    if(m.act==='home')return {code:'OK',items:[...first.filter(r=>r.pin),...recents.slice(0,5)].map(simple)};
    const query=norm(m.q);
    if(!query)return {code:'STALE'};
    const scroll=scrollBox(recents.at(-1))||scrollBox(first.at(-1));
    const url=win.location.href;
    let touched=false;
    const touch=e=>{if(e.isTrusted)touched=true};
    const start=scroll?.scrollTop||0;
    const valid=()=>!touched&&win.location.href===url&&Date.now()<m.until-200&&scroll?.isConnected&&quiet();
    const saved=m.act==='deeper'&&last?.q===query&&last.until>Date.now()&&last.url===url?last:null;
    const matches=new Map(saved?.matches||[]);
    let depth=saved?.depth||0;
    const remember=rows=>{for(const r of rows)if(norm(r.title).includes(query)&&matches.size<300)matches.set(r.room,simple(r))};
    remember(first);
    const events=['wheel','pointerdown','keydown','touchstart','input'];
    for(const e of events)doc.addEventListener(e,touch,true);
    try{
      if(valid()&&(!matches.size||m.act==='deeper')){
        let priorCount=matches.size;
        if(depth>0)scroll.scrollTop=Math.max(0,depth-scroll.clientHeight*.25);
        for(let i=0;i<12&&valid()&&matches.size<300;i++){
          const before=scroll.scrollHeight;
          const target=Math.min(before,scroll.scrollTop+Math.max(350,scroll.clientHeight*.85));
          scroll.scrollTop=target;
          depth=scroll.scrollTop;
          let list;
          for(let attempt=0;attempt<6;attempt++){
            await new Promise(r=>setTimeout(r,115));
            if(!valid())break;
            list=snapshot();remember(list);
            if(matches.size>priorCount||scroll.scrollHeight>before||scroll.scrollTop+scroll.clientHeight<before-4)break;
          }
          if(matches.size>priorCount||scroll.scrollHeight===before&&scroll.scrollTop+scroll.clientHeight>=before-4)break;
        }
      }
    }finally{
      for(const e of events)doc.removeEventListener(e,touch,true);
      if(scroll?.isConnected&&!touched&&win.location.href===url&&scroll.scrollTop!==start)scroll.scrollTop=start;
    }
    if(touched||url!==win.location.href)return {code:'CHANGED'};
    last={q:query,url,until:Date.now()+600000,depth,matches:[...matches]};
    return {code:'OK',items:[...matches.values()],partial:true,deeper:!!scroll&&matches.size<300};
  }
  return {read,snapshot};
}

// 011-49. Remember explicit preferences and establish a baseline for unset rooms.
// Only acknowledge the Pro usage notice for a pending direct reply.
function acknowledgePro55(doc){
  const flat=s=>String(s||'').normalize('NFC').replace(/\s+/g,'').toLowerCase();
  const controls='button,[role="button"]';
  const excluded='article,[data-message-author-role],[data-turn],[data-chatgpt-search-unit-key],[data-markdown-text-style],pre,code,[contenteditable="true"],[hidden],[inert],[aria-hidden="true"]';
  const enabled=b=>{
    if(!b.isConnected||b.disabled||b.closest(excluded+', [aria-disabled="true"]')||!b.getClientRects().length)return false;
    const style=doc.defaultView.getComputedStyle(b);
    return style.visibility==='visible'&&style.pointerEvents!=='none'&&Number(style.opacity)>0;
  };
  const buttons=[...doc.querySelectorAll(controls)].filter(b=>
    flat(b.textContent||b.getAttribute('aria-label'))==='알겠습니다'&&enabled(b));
  if(buttons.length!==1)return false;
  const button=buttons[0];
  if(button.closest('a[href]')||button.form&&button.type==='submit')return false;
  const pro=/^(?:pro|프로)(?:는|모드는|를사용하면|사용시)사용(?:량)?한도를더빠르게(?:소진|소모)합니다[.!]?$/;
  for(let box=button.parentElement;box&&box!==doc.body;box=box.parentElement){
    if(box.matches('main,form,article')||box.querySelector('input,textarea,select,a[href],[role="checkbox"],[contenteditable="true"]'))break;
    const label=flat(box.innerText);
    if(label.length>100)break;
    if(!pro.test(label.replace('알겠습니다','')))continue;
    if([...box.querySelectorAll(controls)].some(b=>b!==button&&enabled(b)))return false;
    button.click();
    return true;
  }
  return false;
}



const direct44=(()=>{
  // Without a paired Tab Control extension, keep the original Telegram route available.
  const ids = chrome.runtime.getManifest().externally_connectable?.ids;
  const controller = Array.isArray(ids) && ids.length === 1 && /^[a-p]{32}$/.test(ids[0]) ? ids[0] : null;
  if (!controller) return {mount() {}, blocked: () => false, mode49: () => 'OFF'};

 const K=makeDirectKit44(), A=makeTurnCheck44(K);
 const url=()=>normalizeAutoReturnConversationUrl(location.href), room=()=>K.room(url());
 let activeRoom='',state=null,pending=false,version=0,box,label,caption,control,error='';
 const latest=()=>ctbGetGptUserTurnSnapshot();
 const current=()=>state?.on&&activeRoom===room()&&state.room===activeRoom;
 const blocked=()=>SITE==='chatgpt'&&!!room()&&(!state||activeRoom!==room()||state.on||pending);
 // Only use identifiers attached to the assistant text that owns this code.
 // A turn key or the prefix of a search-unit key can name the user's question.
 function answer46(c,root,uid,stats={}){
   const ids=new Set();
   const role='[data-message-author-role="assistant"],[data-turn="assistant"],[data-conversation-role="assistant"]';
   const search='[data-chatgpt-search-unit-key$=":assistant"]';
   const listAttr='data-chatgpt-search-message-ids';
   const user='[data-message-author-role="user"],[data-turn="user"],[data-chatgpt-search-unit-key$=":user"]';
   let invalid=false;
   Object.assign(stats,{explicit:0,listed:0,groupIsUser:0,conflict:0});
   const put=id=>{
     if(!K.validId(id)||id===uid){invalid=true;return;}
     ids.add(id);
   };
   if(!c?.turn||!root||!c.turn.contains(root)||!c.assistant?.contains(root)||root.closest(user))return '';
   for(let n=root;n;n=n.parentElement){
     if(n.matches(role)||n.matches(search)){
       const id=n.getAttribute('data-message-id');
       if(id!==null){stats.explicit++;put(id)}
       if(n.getAttribute('data-chatgpt-search-unit-key')===uid+':assistant')stats.groupIsUser=1;
       const list=n.getAttribute(listAttr);
       if(list!==null){
         const found=list.match(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/g)||[];
         const rest=list.replace(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/g,'');
         if(!found.length||!/^[\s,\[\]"']*$/.test(rest))invalid=true;
         stats.listed+=found.length;
         found.forEach(put);
       }
     }
     if(n===c.turn)break;
   }
   stats.conflict=+(invalid||ids.size>1);
   return !invalid&&ids.size===1?ids.values().next().value:'';
 }
 // The worker owns the refresh clock. This probe never parses RUN text.
 let active73=Date.now();
 function activity72(){active73=Date.now()}
 function refreshGuard17(m){
   if(room()!==m.room||state?.epoch!==m.epoch)return 'MOVED';
   if(chatgpt_isStreaming())return 'STREAMING';
   if(!idle(m.epoch)||state.pending||state.job||state.claim||installing||legacyBusy49())return 'BUSY';
   if(!navigator.onLine)return 'OFFLINE';
   if(document.readyState!=='complete')return 'LOADING';
   if(Date.now()-active73<15000)return 'RECENT_ACTIVITY';
   if(document.querySelector('[role="dialog"][aria-modal="true"],dialog[open],[role="menu"]'))return 'MODAL';
   const f=ctbReadAutoReturnInputState(url());
   if(f.state==='attachment')return 'ATTACHMENT';
   if(f.state==='ready'&&!clean())return 'DRAFT';
   if(!['missing','ready'].includes(f.state))return 'BUSY';
   if(Array.from(document.querySelectorAll('input[type=file]')).some(n=>n.files?.length)||
      Array.from(document.querySelectorAll('[data-uploading],'+CHATGPT_ATTACHMENT_REMOVE_SELECTOR+','+
        CHATGPT_ATTACHMENT_TILE_SELECTOR)).some(chatgpt_isVisible))return 'ATTACHMENT';
   if(Array.from(document.querySelectorAll('textarea,#prompt-textarea,[contenteditable=true],[role=textbox],input[type=text],input[type=search]'))
      .some(n=>n.value||(!ctbOnlyHints54(n)&&(n.textContent?.trim()||n.querySelector('img:not(.ProseMirror-separator),video,audio,[data-mention]')))))return 'DRAFT';
   if(f.state==='missing')return 'NO_INPUT';
   return latest().entries.length?'CLEAR':'NO_USER_TURN';
 }
 // ChatGPT uses different turn wrappers across conversations.
 const assistantSelector90='[data-message-author-role="assistant"],[data-turn="assistant"],[data-conversation-role="assistant"],[data-chatgpt-search-unit-key$=":assistant"]';
 function answers90(entry,next){
   if(!entry?.message?.isConnected)return [];
   return Array.from(document.querySelectorAll(assistantSelector90)).filter(a=>
     A.after(entry.message,a)&&(!next||A.after(a,next))&&A.visible(a)&&a.textContent.trim());
 }
 // ChatGPT can render paired backticks as inline code in user turns.
 // Reconstruct only those delimiters, without touching the live message.
 function inlineSource90(body){
   if(!body.querySelector('code'))return '';
   const copy=body.cloneNode(true);
   for(const code of copy.querySelectorAll('code')){
     if(code.closest('pre,[hidden],[aria-hidden="true"],[inert],[data-markdown-copy="exclude"]'))continue;
     const value=chatgpt_readCodeNodeText(code);
     if(value&&!/[`\r\n]/.test(value))code.replaceWith('`'+value+'`');
   }
   return chatgpt_readCodeNodeText(copy);
 }
 function postedBody90(node){
   return node.querySelector('[data-markdown-text-style="user-message"],.whitespace-pre-wrap,[data-testid="user-message"]')||node;
 }
 // A whole fenced report may render as a single code viewer.
 function fenced90(node){
   const selector='[data-markdown-copy="code-block"],[id="code-block-viewer"],pre,.cm-content';
   const blocks=Array.from(node.querySelectorAll?.(selector)||[]).filter(n=>!n.parentElement?.closest(selector));
   if(blocks.length!==1)return [];
   const block=blocks[0];
   if(block.querySelector('.cm-gap,.cm-virtualGap,.cm-foldPlaceholder,[data-truncated="true"]'))return [];
   const lines=Array.from(block.querySelectorAll('.cm-line'),l=>l.textContent);
   const text=lines.length?lines.join('\n'):chatgpt_extractCodeText(block);
   if(!text?.trim())return [];
   const fence=String.fromCharCode(96).repeat(3);
   return ['text','','plaintext','markdown','md'].map(lang=>fence+lang+'\n'+text.replace(/\n+$/,'')+'\n'+fence);
 }
 const expandedReports90=new WeakSet();
 function expandReport90(node,expected){
   if(!node?.isConnected||expandedReports90.has(node)||!node.querySelectorAll)return false;
   const buttons=Array.from(node.querySelectorAll('button')).filter(b=>
     /^(?:더 보기|더보기|펼치기|전체 보기|show more|read more|expand)$/i.test(b.innerText.trim())&&
     !b.disabled&&!b.form&&!b.closest('a,pre,code,[contenteditable="true"]')&&!b.closest('[hidden],[inert]'));
   if(buttons.length!==1)return false;
   const preview=chatgpt_getComparableText(postedBody90(node).innerText);
   const full=chatgpt_getComparableText(expected);
   // A prefix authorizes expansion only. Receipt still requires the complete body.
   if(preview.length<128||preview.length>=full.length||!full.startsWith(preview.slice(0,128)))return false;
   expandedReports90.add(node);
   buttons[0].click();
   return true;
 }
 function matchesReport90(entry,expected){
   if(ctbGptPostedInlineMatches(entry,expected))return true;
   // A collapsed turn can be offscreen. Re-read it on the next receipt poll.
   if(expandReport90(entry.message,expected))return false;
   if(!entry.message?.isConnected||!expected.includes('`'))return false;
   if(expected.startsWith('```')&&fenced90(entry.message).some(t=>K.normalizeReply(t)===K.normalizeReply(expected)))return true;
   const source=inlineSource90(postedBody90(entry.message));
   return !!source&&chatgpt_getComparableText(source)===chatgpt_getComparableText(expected);
 }
 // Never return text, conversation ids or the stored digest in diagnostics.
 async function checkPosted90(m){
   if(m.room!==room()||!K.hex(m.digest))return {code:'WRONG_ROOM'};
   const entries=latest().entries;
   for(const entry of entries.slice(-12).reverse()){
     const node=entry.message;
     const body=postedBody90(node);
     for(const text of new Set([body.innerText,body.textContent,chatgpt_readCodeNodeText(body),inlineSource90(body),...fenced90(node)])){
       if(!text||await A.hash(K.normalizeReply(text))!==m.digest)continue;
       if(m.room!==room()||!node.isConnected)return {code:'CHANGED'};
       const next=entries[entries.indexOf(entry)+1]?.message;
       const answers=answers90(entry,next);
       if(answers.length)return {code:answers.some(a=>/\/run\b/i.test(a.textContent))?'MATCH_ANSWER_RUN':'MATCH_ANSWER_NO_RUN'};
       return {code:next?'MATCH_PAST':'MATCH_WAIT_ANSWER'};
     }
   }
   const last=entries.at(-1)?.message;
   return {code:'NOT_IN_RECENT_TURNS',shape:last?[last.textContent.length,last.innerText?.length||0,...['pre','code','.cm-line','.cm-gap','[data-markdown-copy="code-block"]'].map(t=>last.querySelectorAll(t).length),fenced90(last)[0]?.length||0]:[]};
 }
 // Inspection only. Never return page text, identifiers or credentials.
 function inspectRun90(m,reasonCode){
   if(chatgpt_isStreaming())return 'STREAMING';
   if(!idle(m.epoch)||m.room!==room())return 'SCAN_BUSY';
   const entries=latest().entries;
   if(!entries.length)return 'NO_USER_TURN';
   const marker=entries.findIndex(e=>A.idOf(e)===state.seen);
   const first=entries.findIndex(e=>A.idOf(e)===state.firstUid);
   const start=marker>=0?marker+(K.validId(state.base)?0:1):first>=0?first:entries.length-1;
   const user=entries.at(-1).message;
   const roots=document.querySelectorAll('[data-markdown-copy="code-block"],[id="code-block-viewer"],pre,.cm-content');
   let reason='NO_NEW_CODE';
   for(const n of Array.from(roots).reverse()){
     const root=n.closest('[data-markdown-copy="code-block"]')||n.closest('[id="code-block-viewer"]')||n.closest('pre')||n;
     if(!A.after(user,root))continue;
     const lines=root.querySelectorAll('.cm-line');
     const text=(lines.length?Array.from(lines,l=>l.textContent).join('\n'):chatgpt_extractCodeText(root)).replace(/\r\n?/g,'\n').trim();
     if(!/\/run/i.test(text)){reason='NO_RUN_PREFIX';continue}
     if(!entries[start])return 'CURSOR_AT_END';
     if(!root.closest(assistantSelector90))return 'NO_ASSISTANT';
     if(!A.visible(root))return 'BLOCK_HIDDEN';
     if(root.querySelector('.cm-gap,.cm-virtualGap,.cm-foldPlaceholder,[aria-busy="true"],[data-truncated="true"]'))return 'BLOCK_PARTIAL';
     if(!/^\/run[ \t]*\n/.test(text))return text.includes('\n/run\n')?'EXTRA_PREFIX':'BAD_RUN_PREFIX';
     if(!/\n\s*실행해$/.test(text))return text.includes('실행해')?'EXTRA_SUFFIX':'BAD_RUN_END';
     if(K.size(text)>120000)return 'RUN_TOO_LARGE';
     if(!K.parse(text)){
       const tags=[];
       for(const [i,line] of text.split('\n').entries()){
         const hit=/^\s*(REQUEST_ID|CODEX_MODEL|CODEX_SPEED)\s*:\s*(.*)$/i.exec(line);
         if(hit){
           const type=hit[1].toUpperCase(),value=hit[2].trim();
           const valid=type==='REQUEST_ID'?/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value):
             type==='CODEX_SPEED'?/^(low|medium|high)$/.test(value):/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value);
           tags.push(({REQUEST_ID:'R',CODEX_MODEL:'M',CODEX_SPEED:'S'})[type]+(valid?'V':'X')+(i+1));
         }
         if(i&&/^\s*\/(?:run2?|auto2?|fullauto2?)(?:\s|$)/i.test(line))tags.push('N'+(i+1));
       }
       if(tags.length)return ('META'+tags.length+'_'+tags.join('_')).slice(0,32);
       return 'RUN_INVALID_BODY';
     }
     return reasonCode||'STATE_NOT_ELIGIBLE';
   }
   const answers=answers90(entries.at(-1));
   if(!answers.length)return 'NO_NEW_ANSWER';
   return answers.some(a=>/\/run\b/i.test(a.textContent))?'RUN_OUTSIDE_CODE':'ANSWER_NO_RUN';
 }
 function source(info={}){
   const stop=code=>{info.reason=code;return null};
   const entries=latest().entries;
   info.uid=A.idOf(entries.at(-1))||'';
   const marker=entries.findIndex(e=>A.idOf(e)===state.seen);
   const first=entries.findIndex(e=>A.idOf(e)===state.firstUid);
   // In 64 the cursor can be the posted result. Its answer is still new.
   const start=marker>=0?marker+(K.validId(state.base)?0:1):first>=0?first:entries.length-1;
   if(start<0||start>=entries.length)return null;
   const nodes=document.querySelectorAll('[data-markdown-copy="code-block"],[id="code-block-viewer"],pre,.cm-content');
   const searched=new Set();
   for(let i=nodes.length-1;i>=0;i--){
     const n=nodes[i];
     const root=n.closest('[data-markdown-copy="code-block"]')||n.closest('[id="code-block-viewer"]')||n.closest('pre')||n;
     if(searched.has(root))continue;
     searched.add(root);
     if(!A.after(entries[start].message,root))continue;
     const assistant=root.closest(assistantSelector90);
     if(!assistant||!A.visible(root)||root.closest('[data-message-author-role="user"],[data-turn="user"],[data-markdown-text-style="user-message"]')||
        root.querySelector('.cm-gap,.cm-virtualGap,.cm-foldPlaceholder,[aria-busy="true"],[data-truncated="true"]'))continue;
     const lines=root.querySelectorAll('.cm-line');
     const text=(lines.length?Array.from(lines,n=>n.textContent).join('\n'):chatgpt_extractCodeText(root)).replace(/\r\n?/g,'\n').trim();
     const parsed=K.parse(text);
     if(!parsed)continue;
     const user=entries.findLast(e=>A.after(e.message,root)),uid=A.idOf(user);
     if(!uid)return stop('NO_USER_ID');
     const turn=assistant.closest('[data-turn-key],[data-testid^="conversation-turn-"],article')||assistant;
     const aid=answer46({assistant,turn},root,uid);
     if(!aid)return stop('NO_ANSWER_ID');
     // A completed answer permits idle refresh even after its user turn changes.
     if(aid===state.base&&!info.recover)return stop('ALREADY_HANDLED');
     if(Object.keys(parsed.expected).length && user!==entries.at(-1))return stop('OLD_HEADER');
     return {uid,aid,text,parsed};
   }
   return null;
 }

 const clean=()=>{
    const f=ctbReadAutoReturnInputState(url());
    return f.state==='ready'&&!ctbAutoReturnText(f.input)&&!String(f.input.value||'');
 };
 // An unset preference is distinct from a stored OFF. Only the worker may
 // create a room's default. It never replaces a preference, job or hold.
 let draftOn=true,intent=null,first=null,baseline=null,installing=false,launch=false;
 let lastPath='',legacyBusy49=()=>false;
 const draftPage=()=>/^https:\/\/chatgpt\.com\/(?:g\/[^/?#]+\/?)?$/.test(url())&&
   !new URL(location.href).searchParams.has('temporary-chat');
 const placeholder=key=>({room:key,on:true,unset:true});
 const readText49=n=>chatgpt_normalizeComposerText(n||'');
 function watchSubmit49(e){
   if(!e.isTrusted||SITE!=='chatgpt'||!draftPage()||window!==window.top)return;
   try{
     const input=chatgpt_getInputEl();
     if(!input||latest()?.entries?.length)return;
     const target=e.target;
     if(e.type==='keydown'){
       if(e.key!=='Enter'||e.shiftKey||e.altKey||e.isComposing||e.repeat||!input.contains(target))return;
     }else if(e.type==='click'){
       const button=chatgpt_getReadySendButton(input);
       if(!button||!button.contains(target))return;
     }else if(e.type!=='submit'||target!==input.closest('form'))return;
     const text=readText49(ctbAutoReturnText(input)||input.value);
     if(!text.trim()||text.length>120000)return;
     // Compare locally. Neither the question nor its fingerprint is sent.
     intent={until:Date.now()+45000,on:draftOn,hash:A.hash(text).catch(()=>'')};
   }catch{}
 }
 async function matchesFirst49(e,proof){
   if(!proof||proof.until<Date.now()||!e?.turn)return false;
   const expected=await proof.hash;
   if(!expected)return false;
   const selector='[data-markdown-text-style="user-message"],[data-testid="user-message"],.whitespace-pre-wrap';
   const list=Array.from(e.turn.querySelectorAll(selector)).filter(n=>!n.closest('[hidden],[aria-hidden="true"],[inert]'));
   const parts=list.filter(n=>!list.some(p=>p!==n&&p.contains(n)));
   if(parts.length>1)return false;
   const body=parts[0]||e.message;
   if(!body||!e.turn.contains(body))return false;
   for(const value of [body.textContent,body.innerText]){
     if(typeof value==='string'&&value.length<=120000&&await A.hash(readText49(value))===expected)return true;
   }
   return false;
 }
 function draw(){
   if(!box)return;
   const blank=draftPage();
   box.hidden=!room()&&!blank;
   control.checked=blank?draftOn:!!current();
   control.disabled=pending||installing||(!blank&&(!room()||!state));
   caption.textContent=error||(blank?(draftOn?'새 대화 · 자동 켜짐':'새 대화 · 꺼짐'):
     current()?(state.unset?'이전 글 확인 중':(state.project||'새 요청 대기')+' · '+(state.status||'준비')):'');
   caption.title=caption.textContent;
 }
 async function refresh(){
   const key=room(),v=++version;
   const changed=lastPath!==url();
   if(changed){
     activity72();
     first=key&&intent&&intent.until>=Date.now()?intent:null;intent=null;
     if(!key)draftOn=true;
     lastPath=url();
   }
   activeRoom=key;state=null;error='';baseline=null;draw();
   if(!key)return;
   try{
     const name=K.key(key),item=await chrome.storage.local.get(name);
     if(v===version&&key===room()){
       state=item[name]===undefined?placeholder(key):item[name];
       if(!state?.unset)first=null;
     }
   }catch{error='연결 확인 필요'}
   draw();
 }
 // Only move this conversation. The scan is still responsible for deciding
 // whether a complete RUN exists, including when scrolling is not possible.
 let streaming68='', waiting68='';
 const followed68=new Set();
 function follow68(finished){
   try{
     const entry=latest()?.last,uid=A.idOf(entry);
     const epoch=state.epoch;
     // The first scan of a newly enabled conversation must not jump to old history.
     if(!finished&&(!uid||uid===state.seen))return false;
     const key=epoch+':'+(uid||state.base||'');
     if(followed68.has(key))return false;
     // A scan can run between a user post and the start of the answer.
     // Do not consume its one jump. If no answer node mounts at all, the
     // next normal poll still works in a throttled, virtualized tab.
     if(!finished&&waiting68!==key){
       const replies=document.querySelectorAll('[data-message-author-role="assistant"],[data-turn="assistant"],[data-conversation-role="assistant"],[data-chatgpt-search-unit-key$=":assistant"]');
       if(!replies.length||!A.after(entry.message,replies[replies.length-1])){
         waiting68=key;return false;
       }
     }
     const main=document.querySelector('main');
     let el=entry?.turn?.parentElement||main;
     if(!el)return false;
     // Start outside the message, so neither a code editor nor the sidebar moves.
     while(el&&el!==document.body&&el!==document.documentElement){
       if(el.clientHeight>0&&el.scrollHeight>el.clientHeight&&
          /^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY))break;
       el=el.parentElement;
     }
     if(!el||el===document.body||el===document.documentElement)el=document.scrollingElement;
     if(!el)return false;
     if(followed68.size>=128)followed68.delete(followed68.values().next().value);
     followed68.add(key);
     if(el.scrollHeight-el.clientHeight-el.scrollTop<=1)return false;
     el.scrollTo({top:el.scrollHeight,behavior:'instant'});
     return true;
   }catch{return false}
 }
 function watchEnd68(){
   if(!current()||state.unset||pending||state.hold||window.top!==window){
     streaming68='';return;
   }
   if(chatgpt_isStreaming()){activity72();streaming68=state.epoch;return}
   if(streaming68===state.epoch){
     streaming68='';
     activity72();follow68(true);
   }
 }

 async function defaults49(){
   if(lastPath!==url()||activeRoom!==room()){await refresh();return}
   watchEnd68();
   const key=room(),v=version;
   if(!key||pending||installing||!state?.unset||window!==window.top)return;
   if(document.readyState!=='complete'||legacyBusy49()||ctbChainWatcher.active||ctbChainWatcher.sending){
     baseline=null;return;
   }
   const snap=latest(),uid=A.idOf(snap?.last);
   if(!uid||!snap?.last?.key||!snap.last.turn.isConnected||!chatgpt_getInputEl()){baseline=null;return}
   if(!baseline||baseline.uid!==uid||baseline.count!==snap.entries.length||baseline.node!==snap.last.turn){
     baseline={uid,count:snap.entries.length,node:snap.last.turn,at:Date.now()};return;
   }
   if(Date.now()-baseline.at<1800)return;
   installing=true;draw();
   try{
     const proof=first;
     const fresh=snap.entries.length===1&&await matchesFirst49(snap.last,proof);
     if(!fresh&&chatgpt_isStreaming()){baseline=null;return}
     const now=latest();
     if(v!==version||key!==room()||!state?.unset||A.idOf(now?.last)!==uid||
         now.last.turn!==snap.last.turn||now.entries.length!==snap.entries.length)return;
     const on=proof?.on!==false;
     const r=await chrome.runtime.sendMessage({action:'directDefault49',room:key,uid,on,first:!!fresh&&on});
     if(v!==version||key!==room())return;
     if(r?.ok||r?.existing)await refresh();
     else{baseline=null;error='탭 중복·전송 상태 확인'}
   }catch{if(v===version){baseline=null;error='연결 확인 필요'}}
   finally{installing=false;draw()}
 }
 function bindDefaults49(legacyBusy){
   legacyBusy49=legacyBusy;
   if(launch)return;
   launch=true;
   for(const ev of ['keydown','click','submit'])document.addEventListener(ev,watchSubmit49,true);
   document.addEventListener('pointerdown',e=>{
     if(e.isTrusted&&intent&&draftPage()&&e.target?.closest?.('a[href]'))intent=null;
   },true);
   chrome.storage.onChanged.addListener((changes,area)=>{
     const key=room(),name=K.key(key);
     if(!key||area!=='local'||!changes[name])return;
     activity72();
     const next=changes[name].newValue;
     version++;activeRoom=key;lastPath=url();first=null;baseline=null;
     state=next===undefined?placeholder(key):next;error='';draw();
   });
   setInterval(()=>{void defaults49().catch(()=>{baseline=null})},700);
 }

 function mount(panel,legacyBusy){
   if(SITE!=='chatgpt'||!panel||box?.isConnected||window!==window.top)return;
   box=document.createElement('div');box.id='ctb-direct44';
   box.style.cssText='font-size:11px;color:inherit;padding:4px 0;line-height:1.4';
   label=document.createElement('label');label.style.cssText='display:flex;align-items:center;gap:5px;cursor:pointer';
   control=document.createElement('input');control.type='checkbox';
   control.style.cssText='appearance:auto;display:inline;position:static;width:13px;height:13px;accent-color:#13a57c';
   label.append(control,'VM 직접 자동화');
   caption=document.createElement('div');caption.style.cssText='font-size:10px;overflow-wrap:anywhere;max-width:195px';
   box.append(label,caption);panel.querySelector('#ctb-ai-auto-return-label').after(box);
   control.addEventListener('change',async e=>{
     const key=room(),on=control.checked;
     if(!e.isTrusted||pending||installing){draw();return}
     if(!key&&draftPage()){draftOn=on;if(intent)intent.on=on;draw();return}
     if(activeRoom!==key||!key||!state){draw();return}
     const epoch=state.epoch;
     pending=true;error='';draw();
     try{
       const uid=A.idOf(latest()?.last);
       if(on&&(!uid||legacyBusy()||ctbChainWatcher.active||ctbChainWatcher.sending||!clean()||chatgpt_isStreaming()))throw Error('NOT_IDLE');
       if(!on)state={on:false};
       const r=await chrome.runtime.sendMessage({action:'directToggle44',on,room:key,epoch,uid});
       if(!r?.ok)throw Error('BUSY');
       await refresh();
     }catch{await refresh();error='탭 중복·전송 상태 확인'}
     finally{pending=false;draw()}
   });
   bindDefaults49(legacyBusy);
   void refresh();
 }
 function idle(epoch){
   return !!current()&&!state.unset&&!pending&&!state.hold&&state.epoch===epoch&&!ctbChainWatcher.active&&
     !ctbChainWatcher.sending&&!chatgpt_isStreaming()&&window.top===window;
 }
 async function scan(m,info){

   if(!idle(m.epoch)||m.room!==room()){
     if(m.op==='scan'&&current()&&!state.unset&&chatgpt_isStreaming())activity72();
     return null;
   }
   // Inactive tabs may miss a short response. Fall back on the next automatic
   // scan only. Status, registration checks and the reply path never scroll.
   if(m.op==='scan'&&follow68(false)){
     await new Promise(resolve=>setTimeout(resolve,250));
     if(!idle(m.epoch)||m.room!==room()||Date.now()>m.until)return null;
   }
   const a=source(info);
   if(!a)return null;
   // The VM resolves the original text against its registry, then binds the
   // selected project back to this exact room, answer, epoch and SHA-256.
   const project=m.b?.project||state.pending?.project||state.project||'unassigned';
   const b={room:room(),uid:a.uid,aid:a.aid,epoch:m.epoch,project,stage:a.parsed.stage,hash:await A.hash(a.text)};
   if(!idle(m.epoch)||!K.eligible(state,b))return null;
   return {b,source:a};
 }

 // After registration the worker owns the job-to-room binding. Only snapshot
 // the current tail to identify the new receipt, regardless of intervening chat.
 let acknowledged55='';
 function checkNotice55(m){
   if(!current()||state.hold||pending||!K.job(state.job)||state.job===acknowledged55||
      state.epoch!==m.epoch||m.room!==room()||!K.equal(state.pending,m.b))return false;
   if(!acknowledgePro55(document))return false;
   acknowledged55=state.job;
   return true;
 }
 function replyTarget54(m){
   if(m.op==='check'&&checkNotice55(m))return null;
   if(!idle(m.epoch)||m.room!==room()||!K.job(state.job)||
      !K.equal(state.pending,m.b)||!clean())return null;
   if(m.op==='post'&&(state.job!==m.job||state.claim!==m.digest))return null;
   const prev=latest();
   return {b:state.pending,source:{prev}};
 }

 // Store measurements only. A logging failure must never affect the send path.
 function save75(job,values){
   try{
     if(K.job(job))chrome.storage.local.set({['ctb.trace75.'+job]:{...values}}).catch(()=>{});
   }catch{}
 }
 let lastWait75='',lastReason82=null;
 function wait75(){
   try{
     const job=state?.job;
     if(!K.job(job)||state.claim)return;
     const f=ctbReadAutoReturnInputState(url());
     const reason=chatgpt_isStreaming()?'STREAMING':
       state.hold?'HOLD':pending?'PENDING':
       ctbChainWatcher.active||ctbChainWatcher.sending?'CHAIN':
       f.state!=='ready'?({attachment:'ATTACHMENT',busy:'BUSY',missing:'NO_INPUT',target:'MOVED',streaming:'STREAMING'}[f.state]||'NOT_READY'):
       !clean()?'DRAFT':'BINDING';
     if(lastWait75===job+reason)return;
     lastWait75=job+reason;
     save75(job,{at:Date.now(),stage:'PRECHECK',result:reason});
     lastReason82={job,reason};
   }catch{}
 }
 function trace75(m){
   const start=Date.now(),d={at:start,peak:0,inputs:0,clicks:0,readySeen:0,filesSeen:0};
   if(lastReason82?.job===m.job)d.waitReason=lastReason82.reason;
   let input,orig,watching=false;
   const seen=()=>{d.inputs++};
   function record(stage,result){
     try{
       d.stage=stage;d.ms=Date.now()-start;
       if(result)d.result=result;
       d.hidden=+document.hidden;
       d.focus=+document.hasFocus();
       d.modal=+!!document.querySelector('[role="dialog"][aria-modal="true"],dialog[open]');
       d.streaming=+chatgpt_isStreaming();
       d.sameRoom=+(url()===orig);
       d.sameEditor=+!!(input&&input.isConnected&&chatgpt_getInputEl()===input);
       d.jobMatch=+(state?.job===m.job&&state.claim===m.digest);
       if(input){
         d.chars=ctbAutoReturnText(input).trim().length;
         d.peak=Math.max(d.peak,d.chars);
         if(stage==='PASTED')d.immediate=d.chars;
         const a=chatgpt_getAttachmentState(input);
         d.files=a.count;d.uploading=+!!a.busy;
         d.filesSeen=Math.max(d.filesSeen,a.count,+!!a.busy);
         const form=chatgpt_getComposerForm(input);
         d.button=chatgpt_findSendButton(input,form,true)?'READY':
           chatgpt_findSendButton(input,form,false)?'DISABLED':'MISSING';
         if(d.button==='READY')d.readySeen=1;
       }
     }catch{d.sampleError=1}
     save75(m.job,d);
   }
   try{
     input=chatgpt_getInputEl();orig=url();
     d.bytes=new TextEncoder().encode(m.text).length;
     d.length=m.text.length;d.lines=m.text.split('\n').length;
     if(input){input.addEventListener('input',seen,true);watching=true}
   }catch{}
   record('POST');
   return {
     record,
     insert(){d.fallback=1;record('INSERT_TEXT')},
     inputDone(ms){d.inputMs=ms;record('WAIT_BUTTON')},
     buttonReady(ms){d.readySeen=1;d.buttonMs=ms},
     buttonTimeout(ms){d.buttonMs=ms},
     verified(result,count){d.verify=+(result==='OK');d.checks=count;if(!d.verify)d.verifyReason=result},
     paste(e){d.dispatched=+!!e;d.prevented=+!!e?.defaultPrevented},
     sample(n,ready){
       if(ready)d.readySeen=1;
       if(n>d.peak){d.peak=n;if(!d.firstTextMs)d.firstTextMs=Date.now()-start}
     },
     observe(count,seen,streaming){
       d.turns=count;if(seen)d.newTurn=1;if(streaming)d.streamSeen=1;
       if(document.querySelector('[data-testid="conversation-turn-error"],[data-testid="error-message"]'))d.pageError=1;
       if(!navigator.onLine)d.offline=1;
     },
     clicked(){d.clicks++;record('CLICKED')},
     finish(code){
       try{if(watching)input.removeEventListener('input',seen,true)}catch{}
       if(d.inputMs===undefined&&d.dispatched)d.inputMs=Date.now()-start;
       d.last=d.stage;
       record('END',code);
     }
   };
 }
 // Only abandon an exact, untouched paste from the current attempt.
 // A click (including a throwing click handler) makes delivery uncertain.
 function discardOwnPaste82(input,expected,guard,attempt){
   if(!attempt.pasted||attempt.clicked||!input?.isConnected||
      !input.isContentEditable||!guard()||
      input.querySelector('img,video,button,[contenteditable=false]')||
      input.innerText!==expected||ctbAutoReturnText(input)!==expected)return false;
   const doc=input.ownerDocument;
   input.replaceChildren(doc.createElement('p'));
   input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
   return true;
 }
 async function deliver(m,x,trace){
   const b=x.b,expected=m.text,orig=url(),input=chatgpt_getInputEl();
   if(!K.equal(b,m.b)||!K.report(expected)||
      !K.job(m.job)||await A.hash(expected)!==m.digest||!idle(b.epoch)||!clean()||
      state.job!==m.job||!K.equal(state.pending,b)||state.claim!==m.digest)return {code:'GUARD_HOLD'};
   let touched=false;
   let inserting78=false;
   const watch=e=>{if(!inserting78&&e.isTrusted&&input.contains(e.target))touched=true};
   const insert78=fn=>{inserting78=true;try{return fn()}finally{inserting78=false}};
   const events=['beforeinput','input','paste','compositionstart','drop'];
   const guard=()=>{
     if((m.recover&&A.idOf(latest().last)!==b.uid)||touched||!idle(b.epoch)||Date.now()>m.until||url()!==orig||state.claim!==m.digest||state.job!==m.job||
        !K.equal(state.pending,b)||chatgpt_getInputEl()!==input)return false;
     const at=chatgpt_getAttachmentState(input);
     return !at.busy&&!at.count;
   };
   const attempt={pasted:false,clicked:false};
   const pasted63=()=>{
     attempt.pasted=true;
     for(const type of events)document.addEventListener(type,watch,true);
   };
   const notice55=setInterval(()=>{
     if(!touched&&Date.now()<m.until&&url()===orig&&state?.job===m.job&&state?.claim===m.digest)checkNotice55(m);
   },400);
   try{
     const verifyTab44=async()=>{
       const r=await chrome.runtime.sendMessage({action:'directFinal44',job:m.job,b,digest:m.digest});
       return r?.ok===true?'OK':r?.reason||'VERIFY_NO_REPLY';
     };
     const receipt=await chatgpt_pasteInput(expected,true,orig,{
       autoReturn:true,guard44:guard,verifyTab44,pasted63,insert78,beforeClick82:()=>{attempt.clicked=true},trace75:trace,until63:m.until,notice63:()=>checkNotice55(m)
     });
     if(!receipt?.ok||!receipt.sent)return {code:touched?'USER_EDIT':receipt?.code||'INPUT_NOT_READY'};
     // One click only. A different user turn cannot confirm this report.
     const end=Math.min(m.until,Date.now()+90000);
     let sawTurn=false, matched=false;
     while(Date.now()<end){
       if(!current()||state.epoch!==b.epoch||url()!==orig||room()!==b.room||
          state.job!==m.job||state.claim!==m.digest)return {code:'CHANGED'};
       const snap=latest(),prev=x.source.prev;
       let posted=ctbFindNewGptUserTurn(prev,snap);
       // The previous turn can be virtualized away. Require a new stable id,
       // the full report and the original baseline before accepting that case.
       if(!posted&&snap.last&&prev?.last&&A.idOf(prev.last)===b.uid){
         const id=A.idOf(snap.last);
         if(K.validId(id)&&id!==b.uid&&!prev.entries.some(e=>A.idOf(e)===id)&&
            matchesReport90(snap.last,expected))posted=snap.last;
       }
       trace?.observe?.(snap.entries?.length||0,!!posted,chatgpt_isStreaming());
       if(posted){
         sawTurn=true;
         if(matchesReport90(posted,expected)){
           matched=true;
           if(answers90(posted).length||chatgpt_isStreaming())
             return {code:'OBSERVED',uid:A.idOf(posted)};
         }
       }
       await sleep(250);
     }
     return {code:matched?'ANSWER_NOT_STARTED':sawTurn?'BODY_UNCONFIRMED':'NO_NEW_TURN'};
   }finally{
     clearInterval(notice55);
     for(const type of events)document.removeEventListener(type,watch,true);
     try{
       if(!touched)discardOwnPaste82(input,chatgpt_normalizeComposerText(expected),guard,attempt);
     }catch{ /* Preserve the original result if the editor was detached. */ }
   }
 }
 if(SITE==='chatgpt'&&window===window.top)chrome.runtime.onMessage.addListener((m,s,send)=>{
    if(m?.action!=='directTab44'||s.id!==chrome.runtime.id||s.tab)return;
    (async()=>{
      if(!Number.isSafeInteger(m.until)||m.until<Date.now()||m.until>Date.now()+(m.op==='post'?200000:55000))return {code:'EXPIRED'};
      if(m.op==='refresh17')return {code:refreshGuard17(m)};
      if(m.op==='checkPosted90')return checkPosted90(m);
      if(m.recover){
        if(!idle(m.epoch)||room()!==m.room||!clean()||!K.binding(m.b))return {code:'WAIT'};
        const a=source({recover:true});
        if(!a||a.uid!==m.b.uid||a.aid!==m.b.aid||await A.hash(a.text)!==m.b.hash||
           A.idOf(latest().last)!==a.uid)return {code:'CHANGED'};
        if(m.afterFailure){
          if(performance.timeOrigin<=m.afterFailure||document.readyState!=='complete'||!navigator.onLine||
             document.querySelector('[role="dialog"][aria-modal="true"],[data-testid="conversation-turn-error"]'))return {code:'WAIT'};
          const posted=await checkPosted90(m);
          if(posted.code!=='NOT_IN_RECENT_TURNS'||A.idOf(latest().last)!==a.uid)return {code:'CHANGED'};
        }
        if(m.op==='recoverCheck')return {code:'READY'};
      }
      const returning=m.op==='post'||(m.op==='check'&&state?.job);
      const info={};
      const x=returning?replyTarget54(m):await scan(m,info);
      if(m.op==='inspect60')return {code:x?'NEW_RUN':inspectRun90(m,info.reason)};
      if(!x||m.b&&!K.equal(x.b,m.b)){
        if(m.op==='scan')return {code:'WAIT',reason:info.reason||inspectRun90(m,info.reason)};
        if(returning&&m.op==='check')wait75();
        if(m.op==='post'&&K.job(m.job))save75(m.job,{at:Date.now(),stage:'POST',result:'TARGET_NOT_READY'});
        return {code:'WAIT'};
      }
      if(m.op==='scan')return {code:'FOUND',b:x.b,raw:x.source.text};
      if(m.op==='check')return {code:'READY',b:x.b};
      if(m.op==='post'){
        const trace=trace75(m);
        let result;
        try{result=await deliver(m,x,trace);return result}
        finally{trace.finish(result?.code||'TAB_ERROR')}
      }
      return {code:'WAIT'};
    })().then(send,()=>send({code:'TAB_ERROR'}));return true;
 });
 // 011-50. No title or composer contents in the close check.
 if(SITE==='chatgpt'&&window===window.top){
   const page=crypto.randomUUID(),side=sidebarReader50(document,window,K);
   let touch=0;
   for(const n of ['input','keydown','pointerdown','paste','drop','compositionstart'])document.addEventListener(n,e=>{if(e.isTrusted){touch=Date.now();activity72()}},true);
   const quiet=()=>!pending&&!installing&&!legacyBusy49()&&!ctbChainWatcher.active&&!ctbChainWatcher.sending&&
     !state?.hold&&!state?.job&&!state?.pending&&!state?.claim&&!state?.unset&&
     !document.querySelector('[role="dialog"][aria-modal="true"],dialog[open],[role="menu"]')&&
     !chatgpt_isStreaming()&&clean()&&Date.now()-touch>1500;
   chrome.runtime.onMessage.addListener((m,s,send)=>{
     if(m?.action!=='rooms50'||s.id!==chrome.runtime.id||s.tab)return;
     (async()=>{
       const here=location.href;
       if(here!==m.url||!Number.isSafeInteger(m.until)||m.until<Date.now()||m.until>Date.now()+6000)return {code:'CHANGED'};
       if(m.act==='stamp')return {code:'OK',page};
       if(m.act==='refreshGuard64'){
         if(m.page!==page||pending||installing||state?.job||state?.pending||state?.claim||
           ctbChainWatcher.sending||chatgpt_isStreaming()||!clean())return {code:'BLOCKED'};
         return {code:'SAFE',page};
       }
       if(m.act==='guard'){
         if(m.page!==page||!quiet()||room()&&(!state||state.room!==room()||activeRoom!==room())||!room()&&!draftPage())return {code:'BLOCKED'};
         const a=current()&&source();
         if(a)return {code:'BLOCKED'};
         if(!quiet()||location.href!==here||Date.now()>=m.until)return {code:'BLOCKED'};
         return {code:'SAFE',page};
       }
       if(!['home','find','deeper'].includes(m.act))return {code:'STALE'};
       const result=await side.read(m,quiet);
       if(location.href!==here||Date.now()>m.until)return {code:'CHANGED'};
       return result;
     })().then(send,()=>send({code:'BLOCKED'}));return true;
   });
 }

 const mode49=()=>draftPage()?(draftOn?'NEW_ON':'NEW_OFF'):
    (!room()?'OUTSIDE':activeRoom!==room()||!state?'LOADING':state.unset?'INITIALIZING':
     !state.on?'OFF':state.hold?'HOLD':state.job||state.pending?'IN_PROGRESS':'ON');
 return {mount,blocked,mode49};
})();

function injectAIWidget() {
  if (document.getElementById('ctb-ai-panel')) return;

  // CSS 주입 (최초 1회)
  if (!document.getElementById('ctb-bridge-style')) {
    const style = document.createElement('style');
    style.id = 'ctb-bridge-style';
    style.textContent = PANEL_STYLES;
    document.head.appendChild(style);
  }

  const panel = document.createElement('div');
  panel.id = 'ctb-ai-panel';
  panel.innerHTML = `
    <div id="ctb-ai-title">
      <span id="ctb-ai-title-text">🔗 → Telegram</span>
      <div id="ctb-ai-controls">
        <button id="ctb-ai-minimize" title="최소화">−</button>
        <button id="ctb-ai-refresh" title="새로고침">↺</button>
        <button id="ctb-ai-close" title="닫기">✕</button>
      </div>
    </div>
    <div id="ctb-body">
      <div id="ctb-deepseek-balance-row">
        <div id="ctb-deepseek-current" title="DeepSeek 현재 잔액">$KEY</div>
        <div id="ctb-deepseek-usage" title="기록된 1분 사용금액"><button id="ctb-deepseek-prev" class="ctb-deepseek-arrow" title="이전 사용 기록">&lt;</button>
          <span id="ctb-deepseek-usage-value">$0.00</span>
          <button id="ctb-deepseek-next" class="ctb-deepseek-arrow" title="다음 사용 기록">&gt;</button>
        </div>
      </div>
      <button id="ctb-ai-btn1" class="ctb-btn ctb-tg">📤 → Telegram</button>
      <select id="ctb-ai-source-select" style="width:100%;margin-bottom:5px;padding:2px;font-size:9px;background:#2a2a55;color:#a78bfa;border:1px solid #3a3a5c;border-radius:5px;"><option value="">AI 탭 목록 받는 중...</option></select>
      <div id="ctb-ai-current-tab-label" style="display:none;width:100%;margin-bottom:5px;padding:3px 4px;font-size:9px;background:#2a2a55;color:#a78bfa;border:1px solid #3a3a5c;border-radius:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
      <div id="ctb-mode-row">
        <button id="ctb-ai-mode-full" class="ctb-mode-btn">전체</button>
        <button id="ctb-ai-mode-code" class="ctb-mode-btn ctb-mode-active">코드</button>
      </div>
      <label id="ctb-ai-autosend-label" style="display:flex !important;align-items:center;gap:4px;margin-top:2px;cursor:pointer">
        <input type="checkbox" id="ctb-ai-autosend" checked style="width:13px;height:13px;opacity:1;display:inline;flex-shrink:0;position:static;appearance:auto;accent-color:#2AABEE" />
        <span>전송까지 자동으로</span>
      </label>
      <label id="ctb-ai-auto-return-label" style="display:flex !important;align-items:center;gap:4px;margin-top:2px;cursor:pointer">
        <input type="checkbox" id="ctb-ai-auto-return" style="width:13px;height:13px;opacity:1;display:inline;flex-shrink:0;position:static;appearance:auto;accent-color:#2AABEE" />
        <span>완료보고 → GPT 자동전달</span>
      </label>
      <button id="ctb-ai-auto-enable-conversation" class="ctb-btn" style="display:none">이 대화 자동전송·자동회신 허용</button>
      <button id="ctb-ai-auto-return-cancel" class="ctb-btn" style="display:none">취소</button>
      <button id="ctb-ai-switch" class="ctb-switch-btn">🔁 위젯 전환</button>
      <div id="ctb-status"></div>
      <div id="ctb-automation-info"
        style="display:none;margin-top:6px;padding-top:5px;border-top:1px solid #7775;font-size:9px;line-height:1.6;white-space:pre-line;overflow-wrap:anywhere">
      </div>
    </div>
    <span class="ctb-runtime-build">확장 ${CTB_RUNTIME_BUILD}</span>
  `;

  document.body.appendChild(panel);

  {
    const cancelLayoutStatus =
      panel.querySelector('#ctb-status');

    const cancelLayoutButton =
      panel.querySelector(
        '#ctb-ai-auto-return-cancel'
      );

    if (
      !cancelLayoutStatus ||
      !cancelLayoutButton
    ) {
      throw new Error(
        '061-13c: 자동회신 상태 또는 취소 버튼을 찾지 못함'
      );
    }

    const cancelStatusRow =
      document.createElement('div');

    cancelStatusRow.id = 'ctb-ai-status-row';

    cancelLayoutStatus.parentNode.insertBefore(
      cancelStatusRow,
      cancelLayoutStatus
    );

    cancelStatusRow.appendChild(
      cancelLayoutStatus
    );

    cancelStatusRow.appendChild(
      cancelLayoutButton
    );

    cancelLayoutButton.classList.remove(
      'ctb-btn'
    );

    cancelLayoutButton.textContent = '취소';

    cancelLayoutButton.title =
      'GPT 자동회신 취소';

    cancelLayoutButton.style.removeProperty(
      'background'
    );

    cancelLayoutButton.style.removeProperty(
      'width'
    );

    cancelLayoutButton.style.removeProperty(
      'padding'
    );

    cancelLayoutButton.style.removeProperty(
      'color'
    );

    cancelLayoutButton.style.removeProperty(
      'border'
    );
  }

  panel.dataset.ctbUiState =
    'normal';

  panel.dataset.ctbRouteVisible =
    'false';

  makeDraggable(
    panel,
    '#ctb-ai-title',
    'widgetPos_ai'
  );

  // ── 최소화/복원 ──
  let isMinimized = false;

  const bodyEl =
    panel.querySelector(
      '#ctb-body'
    );

  const controlsEl =
    panel.querySelector(
      '#ctb-ai-controls'
    );

  const titleTextEl =
    panel.querySelector(
      '#ctb-ai-title-text'
    );

  const titleEl =
    panel.querySelector(
      '#ctb-ai-title'
    );

  function applyAIMinimizedVisual() {
    isMinimized = true;

    bodyEl.style.display =
      'none';

    controlsEl.style.display =
      'none';

    panel.style.setProperty(
      'width',
      '36px',
      'important'
    );

    panel.style.height =
      '36px';

    panel.style.setProperty(
      'border-radius',
      '50%',
      'important'
    );

    panel.style.setProperty(
      'padding',
      '0',
      'important'
    );

    panel.style.justifyContent =
      'center';

    panel.style.alignItems =
      'center';

    panel.style.cursor =
      'pointer';

    titleEl.style.marginBottom =
      '0';

    titleEl.style.cursor =
      'pointer';

    titleTextEl.style.fontSize =
      '18px';

    titleTextEl.textContent =
      '🔗';
  }

  function applyAINormalVisual() {
    isMinimized = false;

    bodyEl.style.display =
      '';

    controlsEl.style.display =
      '';

    panel.style.setProperty(
      'width',
      '110px',
      'important'
    );

    panel.style.height =
      '';

    panel.style.setProperty(
      'border-radius',
      '12px',
      'important'
    );

    panel.style.setProperty(
      'padding',
      '9px 10px',
      'important'
    );

    panel.style.justifyContent =
      '';

    panel.style.alignItems =
      '';

    panel.style.cursor =
      '';

    titleEl.style.marginBottom =
      '7px';

    titleEl.style.cursor =
      'grab';

    titleTextEl.style.fontSize =
      '10px';

    titleTextEl.textContent =
      '🔗 → Telegram';
  }

  panel.__ctbApplyVisualState =
    function(state) {
      if (state === 'minimized') {
        applyAIMinimizedVisual();
      } else {
        applyAINormalVisual();
      }
    };

  panel
    .querySelector(
      '#ctb-ai-minimize'
    )
    .addEventListener(
      'click',
      function(e) {
        e.stopPropagation();

        setPanelUiState(
          panel,
          'widgetUiState_ai',
          'minimized',
          true
        );
      }
    );

  let aiPanelRefreshBusy = false;

  panel.querySelector('#ctb-ai-refresh')
    .addEventListener('click', function(e) {
      e.stopPropagation();

      if (aiPanelRefreshBusy) return;

      aiPanelRefreshBusy = true;

      const refreshButton = e.currentTarget;
      refreshButton.disabled = true;
      setStatus('↺ 새로고침 중...');

      const finish = function(ok, message, state) {
        aiPanelRefreshBusy = false;
        refreshButton.disabled = false;

        if (
          ok && SITE === 'chatgpt' &&
          ['idle','acknowledged'].includes(state) &&
          !initialAutoBusy &&
          !telegramSendQueued &&
          !telegramSendQueueSending &&
          !ctbChainWatcher.active
        ) {
          ctbInitialAutoLastFailure = null;
          ctbInitialAutoDiagnostic = '새 /run 대기 중';
        }

        if (!ok) {
          setStatus(
            message || '❌ 패널 정보 새로고침 실패',
            'err'
          );
        }
      };

      runBridgeRefreshHandler(
        'aiSource',
        function(sourceOk) {
          if (sourceOk !== true) {
            finish(false);
            return;
          }

          try {
            chrome.storage.local.get(
              [
                'bridge_mode',
                'bridge_autosend_ai',
                'bridge_auto_return_enabled'
              ],
              function(settings) {
                const storageError =
                  chrome.runtime.lastError;

                if (storageError) {
                  finish(false);
                  return;
                }

                try {
                  applyCopyMode(
                    settings?.bridge_mode === 'full'
                      ? 'full'
                      : 'code'
                  );

                  if (SITE === 'chatgpt') {
                    ctbLoadGptTabSettings();
                  } else {
                    autoCheck.checked =
                      settings?.bridge_autosend_ai !== false;

                    autoReturnCheck.checked =
                      settings?.bridge_auto_return_enabled === true;
                  }

                  refreshDeepSeekBalanceBox();
                  applyDeepSeekPeakStyle();
                  checkStreaming();

                  syncBridgeTargetPickerVisibility();

                  if (
                    typeof panel.__ctbApplyVisualState ===
                      'function'
                  ) {
                    panel.__ctbApplyVisualState(
                      normalizePanelUiState(
                        panel.dataset.ctbUiState
                      )
                    );
                  }

                  syncPanelDisplay(panel);

                  setStatus(
                    '↺ 패널 정보 새로고침 완료',
                    'ok'
                  );

                  // 현재 자동회신 상태를 저장소에서 재조회한다.
                  // 진행 중인 예약은 수정하지 않는다.
                  refreshAutoReturnRouteStatus();

                  ctbRecoverPanelAfterRefresh(
                    setStatus,finish
                  );
                } catch (error) {
                  finish(false);
                }
              }
            );
          } catch (error) {
            finish(false);
          }
        }
      );
    });

  panel.addEventListener(
    'click',
    function() {
      if (
        panel.dataset.ctbUiState ===
        'minimized'
      ) {
        setPanelUiState(
          panel,
          'widgetUiState_ai',
          'normal',
          true
        );
      }
    }
  );

  panel
    .querySelector(
      '#ctb-ai-close'
    )
    .addEventListener(
      'click',
      function(e) {
        e.stopPropagation();

        setPanelUiState(
          panel,
          'widgetUiState_ai',
          'closed',
          true
        );
      }
    );

  // ── 복사 모드 토글 ──
  const modFullBtn = panel.querySelector('#ctb-ai-mode-full');
  const modCodeBtn = panel.querySelector('#ctb-ai-mode-code');
  const applyCopyMode = (mode) => {
    if (mode === 'full') {
      copyMode = 'full';
      modFullBtn.classList.add('ctb-mode-active');
      modCodeBtn.classList.remove('ctb-mode-active');
    } else {
      copyMode = 'code';
      modCodeBtn.classList.add('ctb-mode-active');
      modFullBtn.classList.remove('ctb-mode-active');
    }
  };
  chrome.storage.local.get(['bridge_mode'], (res) => {
    if (res?.bridge_mode) applyCopyMode(res.bridge_mode);
  });
  modFullBtn.addEventListener('click', () => {
    copyMode = 'full'; chrome.storage.local.set({ bridge_mode: 'full' });
    modFullBtn.classList.add('ctb-mode-active');
    modCodeBtn.classList.remove('ctb-mode-active');
  });
  modCodeBtn.addEventListener('click', () => {
    copyMode = 'code'; chrome.storage.local.set({ bridge_mode: 'code' });
    modCodeBtn.classList.add('ctb-mode-active');
    modFullBtn.classList.remove('ctb-mode-active');
  });

  // ── 상태 표시 ──
  const statusEl = panel.querySelector('#ctb-status');
  const btn1 = panel.querySelector('#ctb-ai-btn1');
  const autoCheck = panel.querySelector('#ctb-ai-autosend');
  const autoReturnCheck = panel.querySelector('#ctb-ai-auto-return');
  direct44.mount(panel,()=>!!(telegramSendQueued||telegramSendQueueSending||currentAutoReturnRoute));
  const autoReturnLabel = panel.querySelector('#ctb-ai-auto-return-label');
  const autoReturnCancelButton = panel.querySelector(
    '#ctb-ai-auto-return-cancel'
  );

  if (autoReturnLabel && SITE !== 'chatgpt') {
    autoReturnLabel.style.setProperty(
      'display',
      'none',
      'important'
    );
  }
  const deepSeekCurrentEl = panel.querySelector('#ctb-deepseek-current');
  const deepSeekUsageEl = panel.querySelector('#ctb-deepseek-usage');
  const deepSeekUsageValueEl = panel.querySelector('#ctb-deepseek-usage-value');
  const deepSeekPrevBtn = panel.querySelector('#ctb-deepseek-prev');
  const deepSeekNextBtn = panel.querySelector('#ctb-deepseek-next');
  let deepSeekBalanceState = null;
  let deepSeekUsageHistory = [];
  let deepSeekUsageIndex = 0;

  function formatDeepSeekMoney(amount, currency) {
    const n = Number(amount);
    if (!Number.isFinite(n)) {
      if (currency === 'CNY') return '¥--';
      if (currency && currency !== 'USD') return currency + ' --';
      return '$--';
    }
    if (currency === 'CNY') return '¥' + n.toFixed(2);
    if (currency && currency !== 'USD') return currency + ' ' + n.toFixed(2);
    return '$' + n.toFixed(2);
  }

  function formatDeepSeekRecordTime(timestamp) {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return yy + '.' + mm + '.' + dd + ' ' + hh + ':' + mi;
  }

  const DEEPSEEK_CHINA_PUBLIC_HOLIDAYS_2026 =
    new Set([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',

      '2026-02-15',
      '2026-02-16',
      '2026-02-17',
      '2026-02-18',
      '2026-02-19',
      '2026-02-20',
      '2026-02-21',
      '2026-02-22',
      '2026-02-23',

      '2026-04-04',
      '2026-04-05',
      '2026-04-06',

      '2026-05-01',
      '2026-05-02',
      '2026-05-03',
      '2026-05-04',
      '2026-05-05',

      '2026-06-19',
      '2026-06-20',
      '2026-06-21',

      '2026-09-25',
      '2026-09-26',
      '2026-09-27',

      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
      '2026-10-05',
      '2026-10-06',
      '2026-10-07'
    ]);

  function getDeepSeekChinaDateInfo(now) {
    const formatter =
      new Intl.DateTimeFormat(
        'en-CA',
        {
          timeZone: 'Asia/Shanghai',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          weekday: 'short'
        }
      );

    const values = {};

    formatter
      .formatToParts(now)
      .forEach(function(part) {
        if (
          part.type !== 'literal'
        ) {
          values[part.type] =
            part.value;
        }
      });

    return {
      dateKey:
        values.year +
        '-' +
        values.month +
        '-' +
        values.day,
      weekday:
        values.weekday || ''
    };
  }

  function getDeepSeekPeakStateNow() {
    const now =
      new Date();

    const china =
      getDeepSeekChinaDateInfo(
        now
      );

    const isWeekend =
      china.weekday === 'Sat' ||
      china.weekday === 'Sun';

    if (isWeekend) {
      return {
        isPeak: false,
        reason: '주말'
      };
    }

    if (
      DEEPSEEK_CHINA_PUBLIC_HOLIDAYS_2026
        .has(china.dateKey)
    ) {
      return {
        isPeak: false,
        reason: '중국 공휴일'
      };
    }

    const utcHour =
      now.getUTCHours();

    const isPeak =
      (
        utcHour >= 1 &&
        utcHour < 4
      ) ||
      (
        utcHour >= 6 &&
        utcHour < 10
      );

    return {
      isPeak: isPeak,
      reason:
        isPeak
          ? '피크 시간'
          : '일반 시간'
    };
  }

  function isDeepSeekPeakHourNow() {
    return (
      getDeepSeekPeakStateNow()
        .isPeak
    );
  }

  function applyDeepSeekPeakStyle() {
    const row =
      panel.querySelector(
        '#ctb-deepseek-balance-row'
      );

    if (!row) {
      return;
    }

    const peakState =
      getDeepSeekPeakStateNow();

    row.classList.toggle(
      'ctb-deepseek-peak',
      peakState.isPeak
    );

    if (peakState.isPeak) {
      row.title =
        'DeepSeek 피크: 월-금 UTC 01:00-04:00 / 06:00-10:00';
    } else {
      row.title =
        'DeepSeek 오프피크: ' +
        peakState.reason;
    }
  }

  function clampDeepSeekUsageIndex() {
    if (!deepSeekUsageHistory.length) {
      deepSeekUsageIndex = 0;
      return;
    }
    if (deepSeekUsageIndex < 0) deepSeekUsageIndex = 0;
    if (deepSeekUsageIndex > deepSeekUsageHistory.length - 1) {
      deepSeekUsageIndex = deepSeekUsageHistory.length - 1;
    }
  }

  function renderDeepSeekBalanceBox() {
    if (!deepSeekCurrentEl || !deepSeekUsageEl || !deepSeekUsageValueEl) return;

    applyDeepSeekPeakStyle();

    const state = deepSeekBalanceState;

    if (!state || !state.configured) {
      deepSeekCurrentEl.textContent = '$KEY';
      deepSeekCurrentEl.title = '설정창에서 DeepSeek API 키를 저장하세요.';
    } else if (state.status === 'error') {
      deepSeekCurrentEl.textContent = '$ERR';
      deepSeekCurrentEl.title = state.error || 'DeepSeek 잔액 조회 실패';
    } else if (state.status === 'ok') {
      deepSeekCurrentEl.textContent = formatDeepSeekMoney(state.amount, state.currency || 'USD');
      deepSeekCurrentEl.title = 'DeepSeek 현재 잔액' + (state.updatedAt ? ' / ' + formatDeepSeekRecordTime(state.updatedAt) : '');
    } else {
      deepSeekCurrentEl.textContent = '$--';
      deepSeekCurrentEl.title = 'DeepSeek 잔액 대기 중';
    }

    clampDeepSeekUsageIndex();

    const record = deepSeekUsageHistory[deepSeekUsageIndex] || null;
    const fallbackCurrency = state && state.currency ? state.currency : 'USD';

    if (record) {
      deepSeekUsageValueEl.textContent = formatDeepSeekMoney(record.amount, record.currency || fallbackCurrency);
      deepSeekUsageEl.title = formatDeepSeekRecordTime(record.timestamp);
    } else {
      deepSeekUsageValueEl.textContent = formatDeepSeekMoney(0, fallbackCurrency);
      deepSeekUsageEl.title = '기록된 사용금액 없음';
    }

    if (deepSeekPrevBtn) {
      deepSeekPrevBtn.disabled = !deepSeekUsageHistory.length || deepSeekUsageIndex >= deepSeekUsageHistory.length - 1;
    }
    if (deepSeekNextBtn) {
      deepSeekNextBtn.disabled = !deepSeekUsageHistory.length || deepSeekUsageIndex <= 0;
    }
  }

  function applyDeepSeekBalanceResponse(res) {
    if (!res || !res.ok) {
      if (!deepSeekBalanceState) {
        deepSeekBalanceState = {
          configured: false,
          status: 'idle',
          currency: 'USD',
          amount: null
        };
      }
      renderDeepSeekBalanceBox();
      return;
    }
    deepSeekBalanceState = res.state || null;
    deepSeekUsageHistory = Array.isArray(res.history) ? res.history : [];
    clampDeepSeekUsageIndex();
    renderDeepSeekBalanceBox();
  }

  function refreshDeepSeekBalanceBox() {
    try {
      chrome.runtime.sendMessage({ action: 'getDeepSeekBalanceState' }, function(res) {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          renderDeepSeekBalanceBox();
          return;
        }
        applyDeepSeekBalanceResponse(res);
      });
    } catch (e) {
      renderDeepSeekBalanceBox();
    }
  }

  if (deepSeekPrevBtn) {
    deepSeekPrevBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (deepSeekUsageIndex < deepSeekUsageHistory.length - 1) {
        deepSeekUsageIndex += 1;
        renderDeepSeekBalanceBox();
      }
    });
  }

  if (deepSeekNextBtn) {
    deepSeekNextBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (deepSeekUsageIndex > 0) {
        deepSeekUsageIndex -= 1;
        renderDeepSeekBalanceBox();
      }
    });
  }

  refreshDeepSeekBalanceBox();
  applyDeepSeekPeakStyle();
  setInterval(refreshDeepSeekBalanceBox, 15000);
  setInterval(function() {
    applyDeepSeekPeakStyle();
    renderDeepSeekBalanceBox();
  }, 60000);

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function(changes, areaName) {
      if (areaName !== 'local') return;
      if (changes.bridge_deepseek_balance_state || changes.bridge_deepseek_usage_history) {
        if (changes.bridge_deepseek_balance_state) {
          deepSeekBalanceState = changes.bridge_deepseek_balance_state.newValue || null;
        }
        if (changes.bridge_deepseek_usage_history) {
          deepSeekUsageHistory = Array.isArray(changes.bridge_deepseek_usage_history.newValue)
            ? changes.bridge_deepseek_usage_history.newValue
            : [];
        }
        clampDeepSeekUsageIndex();
        renderDeepSeekBalanceBox();
      }
    });
  }
  const AI_SOURCE_COLORS = { chatgpt: '#10A37F', claude: '#D97757', gemini: '#EA4335' };
  let aiSourceTarget = null;
  const aiSourceSelect = panel.querySelector('#ctb-ai-source-select');
  const aiCurrentTabLabel = panel.querySelector('#ctb-ai-current-tab-label');
  const isCurrentPageAI = SITE === 'chatgpt' || SITE === 'claude' || SITE === 'gemini';
  const applyAISource = function(tabInfo) {
    aiSourceTarget = tabInfo;
    renderTelegramQueueButton();
  };

  function getSelectedAISourceTabId() {
    if (aiSourceSelect && aiSourceSelect.value) {
      return Number(aiSourceSelect.value);
    }
    return aiSourceTarget ? aiSourceTarget.id : null;
  }

  function getSelectedAISource() {
    /*
     * AI 사이트 자체에서 버튼을 누른 경우에는
     * 현재 탭이 source다.
     *
     * id:null은 background에서 sender.tab을 사용하라는 뜻이며,
     * sender가 AI URL일 때만 허용된다.
     */
    if (isCurrentPageAI) {
      return {
        id: null,
        url: location.href,
        title:
          document.title ||
          SITE_NAME ||
          ''
      };
    }

    /*
     * Telegram 페이지에서는 select에서 사용자가 선택한
     * 실제 AI tab만 source가 될 수 있다.
     */
    if (
      !aiSourceSelect ||
      aiSourceSelect.selectedIndex < 0
    ) {
      return null;
    }

    const selected =
      aiSourceSelect.options[
        aiSourceSelect.selectedIndex
      ];

    if (
      !selected ||
      !selected.value
    ) {
      return null;
    }

    const id =
      Number(selected.value);

    const url =
      String(
        selected.dataset.url || ''
      );

    const title =
      String(
        selected.title ||
        selected.textContent ||
        ''
      );

    if (
      !Number.isFinite(id) ||
      id <= 0
    ) {
      return null;
    }

    let validAiUrl = false;

    try {
      const parsed =
        new URL(url);

      validAiUrl =
        parsed.protocol === 'https:' &&
        (
          parsed.hostname ===
            'chatgpt.com' ||
          parsed.hostname ===
            'chat.openai.com' ||
          parsed.hostname ===
            'claude.ai' ||
          parsed.hostname ===
            'gemini.google.com'
        );
    } catch (e) {
      validAiUrl = false;
    }

    if (!validAiUrl) {
      return null;
    }

    return {
      id: id,
      url: url,
      title: title
    };
  }

  function updateAISourcePanelUI() {
    if (isCurrentPageAI) {
      if (aiSourceSelect) {
        aiSourceSelect.style.display = 'none';
      }
      if (aiCurrentTabLabel) {
        var currentTitle = document.title || SITE_NAME || '현재 AI 탭';
        aiCurrentTabLabel.style.display = 'block';
        aiCurrentTabLabel.textContent = currentTitle;
        aiCurrentTabLabel.title = currentTitle;
      }
      return;
    }
    if (aiSourceSelect) {
      aiSourceSelect.style.display = '';
    }
    if (aiCurrentTabLabel) {
      aiCurrentTabLabel.style.display = 'none';
      aiCurrentTabLabel.textContent = '';
      aiCurrentTabLabel.title = '';
    }
  }

  const refreshAiSourceTabs = function(done) {
    try {
      chrome.runtime.sendMessage({ action: 'getAiTabs' }, function(res) {
        const runtimeError = chrome.runtime.lastError;

        if (
          runtimeError ||
          !res ||
          !Array.isArray(res.tabs)
        ) {
          if (typeof done === 'function') {
            done(false);
          }
          return;
        }

        if (!res.tabs.length) {
          aiSourceSelect.innerHTML = '<option value="">AI 탭 없음</option>';
          applyAISource(null);
          updateAISourcePanelUI();
          if (typeof done === 'function') done(true);
          return;
        }
        var tabs = res.tabs;
        var previousTargetId = aiSourceTarget ? Number(aiSourceTarget.id) : null;
        var senderTabId = res.senderTabId ? Number(res.senderTabId) : null;
        aiSourceSelect.innerHTML = '';
        tabs.forEach(function(t) {
          var site = 'ai', siteName = 'AI';
          if (t.url.indexOf('chatgpt.com') >= 0 || t.url.indexOf('chat.openai.com') >= 0) { site = 'chatgpt'; siteName = 'ChatGPT'; }
          else if (t.url.indexOf('claude.ai') >= 0) { site = 'claude'; siteName = 'Claude'; }
          else if (t.url.indexOf('gemini.google.com') >= 0) { site = 'gemini'; siteName = 'Gemini'; }
          var o = document.createElement('option');
          o.value = String(t.id); o.textContent = t.title || siteName;
          o.title = t.title || siteName;
          o.dataset.site = site; o.dataset.siteName = siteName;
          o.dataset.url = t.url || '';
          aiSourceSelect.appendChild(o);
        });
        var selectedTabId = null;
        if (isCurrentPageAI && senderTabId && tabs.some(function(tx) { return Number(tx.id) === senderTabId; })) {
          selectedTabId = senderTabId;
        } else if (previousTargetId && tabs.some(function(tx) { return Number(tx.id) === previousTargetId; })) {
          selectedTabId = previousTargetId;
        } else {
          selectedTabId = Number(tabs[0].id);
        }
        aiSourceSelect.value = String(selectedTabId);
        var selectedOption = Array.from(aiSourceSelect.options).find(function(x) { return Number(x.value) === selectedTabId; });
        var selectedTab = tabs.find(function(x) { return Number(x.id) === selectedTabId; });
        if (selectedOption && selectedTab) {
          applyAISource({ site: selectedOption.dataset.site, siteName: selectedOption.dataset.siteName, title: selectedTab.title || selectedOption.textContent, id: selectedTab.id, url: selectedTab.url || '' });
        }
        updateAISourcePanelUI();
        if (typeof done === 'function') done(true);
      });
    } catch(e) {
      aiSourceSelect.innerHTML = '<option value="">AI 탭 오류</option>';
      applyAISource(null);
      updateAISourcePanelUI();
      if (typeof done === 'function') done(false);
    }
  };

  refreshAiSourceTabs();
  registerBridgeRefreshHandler('aiSource', refreshAiSourceTabs);
  aiSourceSelect.addEventListener('change', function() {
    if (telegramSendQueued) {
      cancelTelegramSendQueue(
        '예약 취소 · AI 대상 변경'
      );
    }

    const selected = this.options[this.selectedIndex];

    if (selected && selected.value) {
      applyAISource({
        site: selected.dataset.site,
        siteName: selected.dataset.siteName,
        title: selected.title || selected.textContent,
        id: Number(selected.value),
        url: selected.dataset.url || ''
      });
    } else {
      applyAISource(null);
    }

    _prevStreaming = null;
    checkStreaming();
  });
  if (SITE !== 'chatgpt') {
    chrome.storage.local.get(
      ['bridge_autosend_ai'],
      (res) => {
        if (res?.bridge_autosend_ai !== undefined) {
          autoCheck.checked = res.bridge_autosend_ai;
        }
      }
    );
  }
  autoCheck.addEventListener('change', () => {
    if (SITE === 'chatgpt') {
      ctbSaveGptTabSettings('autoSend');
      return;
    }

    chrome.storage.local.set({
      bridge_autosend_ai: autoCheck.checked
    });
  });
  if (SITE !== 'chatgpt') {
    chrome.storage.local.get(
      ['bridge_auto_return_enabled'],
      (res) => {
        autoReturnCheck.checked =
          res?.bridge_auto_return_enabled === true;
      }
    );
  }
  autoReturnCheck.addEventListener('change', () => {
    if (SITE === 'chatgpt') {
      ctbSaveGptTabSettings('autoReturn');
      return;
    }

    chrome.storage.local.set({
      bridge_auto_return_enabled:
        autoReturnCheck.checked
    });
  });
  const setStatus = (msg, type) => setPanelStatus(statusEl, msg, type);
  const setBtnsDisabled = (v) => setPanelBtnsDisabled([btn1], v);
  let currentAutoReturnRoute = null;
  let ctbAutomationRoutes = [];
  let ctbAutomationLastRouteViewKey = '';
  let ctbAutomationLastLocalHealthyAt = 0;
  let ctbAutomationLastText = '';

  function ctbSelectAutomationRoute(routes) {
    if (
      SITE !== 'chatgpt' ||
      ctbPanelSenderTabId <= 0 ||
      !Array.isArray(routes)
    ) {
      return null;
    }

    const url =
      normalizeAutoReturnConversationUrl(location.href);

    return routes.filter(item =>
      item?.routingVersion === '061-8' &&
      item?.autoReturn === true &&
      item.sourceTabId === ctbPanelSenderTabId &&
      item.sourceConversationUrl === url
    ).sort((a,b) =>
      Number(b.updatedAt || 0) -
      Number(a.updatedAt || 0)
    )[0] || null;
  }

  let autoReturnCancelStateRequest = 0;
  let ctbPanelSenderTabId = 0;
  const CTB_GPT_TAB_SETTINGS_PREFIX =
    'bridge_gpt_tab_settings_';
  const CTB_GPT_SAVED_SETTINGS_KEY =
    'bridge_gpt_saved_settings';

  let ctbGptTabSettingsReady = SITE !== 'chatgpt';
  let ctbPendingGptSettings = {};
  let ctbGptConversationKey = null;
  let ctbGptConversationSettings = null;
  let ctbGptSettingsError = '';
  let ctbGptSettingsLoad = null;
  let ctbInitialBaselineNeeded = true;

  const ctbEnableConversationButton = panel.querySelector('#ctb-ai-auto-enable-conversation');
  ctbEnableConversationButton?.addEventListener('click', () => {
    ctbSyncGptConversation();
    if (!ctbGptTabSettingsReady || !ctbGptConversationKey || ctbGptConversationSettings) return;

    autoCheck.checked = true;
    autoReturnCheck.checked = true;
    ctbPendingGptSettings = {autoSend: true, autoReturn: true};
    ctbPersistGptTabSettings();
  });

  function ctbCurrentGptConversationKey() {
    const match = location.pathname.match(/(?:^|\/)c\/([a-zA-Z0-9-]+)\/?$/);
    return match ? 'bridge_gpt_conversation_settings_' + match[1] : null;
  }

  function ctbSyncGptConversation() {
    const key = ctbCurrentGptConversationKey();
    if (key === ctbGptConversationKey) return;

    ctbGptConversationKey = key;
    ctbInitialBaselineNeeded = true;
    ctbGptConversationSettings = null;
    ctbGptTabSettingsReady = false;
    ctbGptSettingsError = '';
    ctbPendingGptSettings = {};
    ctbGptSettingsLoad = null;
  }

  function ctbLoadGptTabSettings() {
    if (SITE !== 'chatgpt' || ctbPanelSenderTabId <= 0) return;

    ctbSyncGptConversation();
    if (ctbGptTabSettingsReady || ctbGptSettingsLoad) return;

    const tabId = ctbPanelSenderTabId;
    const key = CTB_GPT_TAB_SETTINGS_PREFIX + tabId;
    const conversationKey = ctbGptConversationKey;
    const read = {};
    ctbGptSettingsLoad = read;

    chrome.storage.local.get([
      key,
      ...(conversationKey ? [conversationKey] : []),
      CTB_GPT_SAVED_SETTINGS_KEY,
      'bridge_autosend_ai',
      'bridge_auto_return_enabled'
    ], function(result) {
      const error = chrome.runtime.lastError;
      if (ctbGptSettingsLoad !== read) return;
      ctbGptSettingsLoad = null;

      if (
        tabId !== ctbPanelSenderTabId ||
        conversationKey !== ctbCurrentGptConversationKey()
      ) return;

      if (error) {
        ctbGptSettingsError = '자동전송 설정 읽기 실패 · 재확인 중';
        return;
      }

      const conversation = conversationKey ? result?.[conversationKey] : null;
      const tab = result?.[key];
      const saved = !tab?.conversationKey || tab.conversationKey === conversationKey
        ? tab
        : null;
      const fallback = result?.[CTB_GPT_SAVED_SETTINGS_KEY];

      const settings = {
        autoSend:
          conversation?.autoSend ??
          saved?.autoSend ??
          fallback?.autoSend ??
          (result?.bridge_autosend_ai !== false),
        autoReturn:
          conversation?.autoReturn ??
          saved?.autoReturn ??
          fallback?.autoReturn ??
          (result?.bridge_auto_return_enabled === true),
        ...ctbPendingGptSettings
      };

      autoCheck.checked = settings.autoSend;
      autoReturnCheck.checked = settings.autoReturn;
      ctbGptConversationSettings = conversation || null;
      ctbGptTabSettingsReady = true;
      ctbGptSettingsError = '';

      if (Object.keys(ctbPendingGptSettings).length) {
        ctbPersistGptTabSettings();
      }
    });
  }

  function ctbSaveGptTabSettings(field) {
    const value = field === 'autoSend' ? autoCheck.checked : autoReturnCheck.checked;
    ctbSyncGptConversation();
    ctbPendingGptSettings = {
      ...ctbPendingGptSettings,
      [field]: value
    };

    if (ctbGptTabSettingsReady) {
      ctbPersistGptTabSettings();
    } else {
      ctbLoadGptTabSettings();
    }
  }

  function ctbPersistGptTabSettings() {
    const tabId = ctbPanelSenderTabId;
    const conversationKey = ctbGptConversationKey;
    if (tabId <= 0 || conversationKey !== ctbCurrentGptConversationKey()) return;

    const pending = ctbPendingGptSettings;
    const settings = {
      autoSend: autoCheck.checked,
      autoReturn: autoReturnCheck.checked
    };

    chrome.storage.local.set({
      [CTB_GPT_TAB_SETTINGS_PREFIX + tabId]: {...settings, conversationKey},
      [CTB_GPT_SAVED_SETTINGS_KEY]: settings,
      ...(conversationKey ? {[conversationKey]: settings} : {})
    }, function() {
      const error = chrome.runtime.lastError;

      if (
        tabId !== ctbPanelSenderTabId ||
        conversationKey !== ctbCurrentGptConversationKey() ||
        pending !== ctbPendingGptSettings
      ) return;

      if (error) {
        ctbGptTabSettingsReady = false;
        ctbGptSettingsError = '자동전송 설정 저장 실패 · 재확인 중';
        setStatus('⚠️ 설정 저장 실패','err');
        return;
      }

      ctbGptConversationSettings = conversationKey ? settings : null;
      ctbGptSettingsError = '';
      ctbPendingGptSettings = {};
    });
  }

  if (SITE === 'chatgpt') {
    chrome.storage.onChanged.addListener(function(changes, area) {
      const key = ctbCurrentGptConversationKey();
      if (area !== 'local' || !key || !changes[key]) return;

      ctbSyncGptConversation();
      if (Object.keys(ctbPendingGptSettings).length) return;

      ctbGptConversationSettings = changes[key].newValue || null;
      ctbGptTabSettingsReady = false;
      ctbGptSettingsLoad = null;
      ctbLoadGptTabSettings();
    });
  }

  let ctbPanelSenderResolving = false;

  function ctbResolvePanelSenderTabId() {
    if (
      SITE !== 'chatgpt' ||
      ctbPanelSenderResolving
    ) return;

    ctbPanelSenderResolving = true;

    ctbResolvePositionTabId()
      .then(tabId => {
        if (ctbPanelSenderTabId !== tabId) {
          ctbPanelSenderTabId = tabId;
          ctbGptTabSettingsReady = false;
          refreshAutoReturnRouteStatus();
        }

        if (!ctbGptTabSettingsReady) {
          ctbLoadGptTabSettings();
        }
      })
      .catch(() => {
        if (!ctbGptTabSettingsReady) {
          setStatus(
            '⚠️ 탭 연결 실패 · 재확인 중',
            'err'
          );
        }
      })
      .finally(() => {
        ctbPanelSenderResolving = false;
      });
  }

  function refreshAutoReturnCancelState() {
    const requestId =
      ++autoReturnCancelStateRequest;

    currentAutoReturnRoute = null;

    if (autoReturnCancelButton) {
      autoReturnCancelButton.style.display = 'none';
    }

    if (
      SITE !== 'chatgpt' ||
      !autoReturnCancelButton
    ) {
      return;
    }

    chrome.runtime.sendMessage(
      {
        action: 'ctbGetAutoReturnCancelState'
      },
      function(result) {
        const runtimeError =
          chrome.runtime.lastError;

        if (
          requestId !== autoReturnCancelStateRequest ||
          runtimeError ||
          result?.ok !== true ||
          result?.canCancel !== true ||
          !result.routeId
        ) {
          return;
        }

        currentAutoReturnRoute = {
          routeId: result.routeId,
          status: result.status,
          updatedAt:
            Number(result.updatedAt || 0)
        };

        autoReturnCancelButton.style.display = 'block';
      }
    );
  }

  function applyAutoReturnRouteStatus(routes) {
    if (Array.isArray(routes)) {
      ctbAutomationRoutes = routes;
    }

    if (SITE !== 'chatgpt' || !Array.isArray(routes)) {
      refreshAutoReturnCancelState();
      return;
    }

    const route = ctbSelectAutomationRoute(routes);

    refreshAutoReturnCancelState();

    if (!route) return;
    const viewKey =
      route.routeId + ':' + route.status +
      (
        route.phase === 'chain_dispatch_failed'
          ? ':chain_dispatch_failed'
          : ''
      );

    const repeatedView =
      viewKey === ctbAutomationLastRouteViewKey;

    ctbAutomationLastRouteViewKey = viewKey;

    if (
      route.status === 'awaiting_gpt' &&
      route.phase === 'chain_dispatch_failed'
    ) {
      setStatus(
        '❌ 후속 전송 실패: ' +
          (route.error || '원인 확인 필요') +
          ' · 자동 재전송 차단',
        'err'
      );
      return;
    }
    const view = getAutoReturnRouteStatusView(route.status);
    if (!view) return;

    if (
      view[1] === 'err' ||
      !repeatedView ||
      !statusEl.classList.contains('err')
    ) {
      setStatus(view[0],view[1]);
    }

    if (
      route.status === 'ambiguous' ||
      route.status === 'delivery_failed'
    ) {
      console.warn('[CTB auto return route]', {
        routeId: route.routeId,
        stage: route.stage,
        jobId: route.jobId,
        status: route.status,
        error: route.error || ''
      });
    }
  }

  if (autoReturnCancelButton) {
    autoReturnCancelButton.addEventListener(
      'click',
      function() {
        const route = currentAutoReturnRoute;

        if (
          !route ||
          ![
            'sending',
            'awaiting_job',
            'awaiting_result',
            'awaiting_gpt'
          ].includes(route.status)
        ) {
          setStatus('⚠️ 취소할 자동회신 예약이 없습니다.', 'err');
          return;
        }

        autoReturnCancelButton.disabled = true;

        chrome.runtime.sendMessage(
          {
            action: 'ctbAutoReturnCancel',
            routeId: route.routeId
          },
          function(result) {
            autoReturnCancelButton.disabled = false;
            const runtimeError = chrome.runtime.lastError;

            if (runtimeError || !result?.ok) {
              const latestStatus =
                result?.status || route.status;

              setStatus(
                latestStatus === 'delivering'
                  ? 'GPT 전송이 시작되어 취소할 수 없음'
                  : '❌ ' + (result?.error || '자동회신 취소 실패'),
                'err'
              );
            } else {
              currentAutoReturnRoute = null;
              autoReturnCancelButton.style.display = 'none';
              setStatus('✅ GPT 자동회신 취소 완료', 'ok');
            }

            refreshAutoReturnRouteStatus();
          }
        );
      }
    );
  }

  function refreshAutoReturnRouteStatus() {
    chrome.storage.local.get(
      ['bridge_auto_return_routes'],
      function(res) {
        applyAutoReturnRouteStatus(
          res?.bridge_auto_return_routes
        );
      }
    );
  }

  chrome.storage.onChanged.addListener(
    function(changes, areaName) {
      if (
        areaName === 'local' &&
        changes?.bridge_auto_return_routes
      ) {
        ctbSyncRegisteredCancelledRoutes(
          changes.bridge_auto_return_routes.newValue
        );

        applyAutoReturnRouteStatus(
          changes.bridge_auto_return_routes.newValue
        );

        const chainRoute = Array.isArray(
          changes.bridge_auto_return_routes.newValue
        )
          ? changes.bridge_auto_return_routes.newValue.find(
              function(item) {
                return (
                  item?.routingVersion === '061-8' &&
                  item?.routeId === ctbChainWatcher.routeId
                );
              }
            )
          : null;

        if (ctbChainWatcher.active) {
          const sameWatchedRoute = !!(
            chainRoute &&
            chainRoute.routingVersion === '061-8' &&
            chainRoute.routeId === ctbChainWatcher.routeId &&
            chainRoute.token === ctbChainWatcher.token
          );

          const keepWatching = !!(
            sameWatchedRoute &&
            (
              chainRoute.status === 'delivering' ||
              chainRoute.status === 'awaiting_gpt' ||
              chainRoute.status === 'chain_dispatching'
            )
          );

          if (!keepWatching) {
            ctbChainTrace(
              'N: 감시 종료 · route=' +
              String(chainRoute?.status || '없음')
            );
            ctbChainStopWatcher();
          }
        }
      }
    }
  );

  refreshAutoReturnRouteStatus();
  ctbResolvePanelSenderTabId();

  let telegramSendQueued = false;
  let telegramSendQueueSending = false;
  let telegramSendQueueSource = null;
  let telegramSendQueueAutoSend = true;
  let telegramSendQueueAutoReturn = true;

  function renderTelegramQueueButton() {
    if (telegramSendQueued) {
      btn1.textContent = '⏱ Telegram 예약중';

      btn1.style.setProperty(
        'background',
        '#FFFFFF',
        'important'
      );

      btn1.style.setProperty(
        'color',
        '#2AABEE',
        'important'
      );

      btn1.style.setProperty(
        'border',
        '1px solid #2AABEE',
        'important'
      );

      btn1.title =
        'AI 응답 완료 후 Telegram으로 자동 전송합니다. 다시 누르면 예약을 취소합니다.';

      return;
    }

    btn1.textContent = '📤 → Telegram';

    btn1.style.removeProperty('background');
    btn1.style.removeProperty('color');
    btn1.style.removeProperty('border');

    if (aiSourceTarget) {
      btn1.title =
        (aiSourceTarget.siteName || 'AI') +
        ' - ' +
        (aiSourceTarget.title || '');
    } else {
      btn1.title = '';
    }
  }

  function cancelTelegramSendQueue(message) {
    if (!telegramSendQueued) {
      return;
    }

    telegramSendQueued = false;
    telegramSendQueueSending = false;
    telegramSendQueueSource = null;

    renderTelegramQueueButton();

    if (message) {
      setStatus(message, 'ok');
    }
  }

  function queueTelegramSend(
    sourceAi,
    autoSend,
    autoReturn
  ) {
    telegramSendQueued = true;
    telegramSendQueueSending = false;

    telegramSendQueueSource = sourceAi
      ? {
          id: sourceAi.id ? Number(sourceAi.id) : null,
          url: sourceAi.url || '',
          title: sourceAi.title || ''
        }
      : null;

    telegramSendQueueAutoSend =
      !!autoSend;

    telegramSendQueueAutoReturn =
      !!autoReturn;

    renderTelegramQueueButton();

    setStatus(
      '⏱ Telegram 전송 예약됨'
    );
  }

  function sendAiResponseToTelegram(options) {
    if(direct44.blocked()){
      if(options?.initialRun)initialAutoBusy=false;
      setStatus('VM 직접 자동화 사용 중','err');return;
    }
    const opts = options || {};
    const initialRun = opts.initialRun || null;

    const sourceAi =
      Object.prototype.hasOwnProperty.call(
        opts,
        'sourceAi'
      )
        ? opts.sourceAi
        : getSelectedAISource();

    if (!sourceAi) {
      if (initialRun) {
        note12('원본',initialRun.conversationUrl);initialAutoBusy = false;
      }
      setStatus('❌ 선택한 AI 탭을 찾을 수 없습니다.', 'err');
      return;
    }

    const autoSend =
      Object.prototype.hasOwnProperty.call(
        opts,
        'autoSend'
      )
        ? !!opts.autoSend
        : autoCheck.checked;

    const queued = !!opts.queued;

    const autoReturn =
      Object.prototype.hasOwnProperty.call(
        opts,
        'autoReturn'
      )
        ? !!opts.autoReturn
        : autoReturnCheck.checked;

    if (queued) {
      if (
        !telegramSendQueued ||
        telegramSendQueueSending
      ) {
        return;
      }

      telegramSendQueueSending = true;
    }

    setBtnsDisabled(true);

    setStatus(
      queued
        ? '⏳ 예약 전송 중...'
        : '⏳ 처리 중...'
    );

    chrome.runtime.sendMessage(
      {
        action: initialRun
          ? 'ctbInitialAutoRun'
          : 'aiToTelegram',
        ...(initialRun || {}),
        autoSend: autoSend,
        autoReturn:
          SITE === 'chatgpt' &&
          autoSend === true &&
          autoReturn === true,
        sourceAiTabId: sourceAi.id,
        sourceAiUrl: sourceAi.url,
        sourceAiTitle: sourceAi.title,
        copyTrigger:
          queued ? 'queued' : 'manual'
      },
      function(res) {
        setBtnsDisabled(false);

        const runtimeError =
          chrome.runtime.lastError;

        if (initialRun) {
          initialAutoBusy = false;

          if (runtimeError || res?.ok !== true) {
            const message =
              '❌ 자동전송 실패 · ' +
              String(
                runtimeError?.message ||
                res?.error ||
                '응답 불명확'
              );

            note12(runtimeError?'연결':message,initialRun.conversationUrl);ctbInitialAutoLastFailure = {message};
            ctbInitialAutoDiagnostic = message;
          } else {
            ctbInitialAutoDiagnostic = '자동전송 완료';
            ctbInitialAutoLastFailure = null;
          }
        }

        if (queued) {
          telegramSendQueueSending = false;
        }

        if (runtimeError) {
          if (queued) {
            telegramSendQueued = false;
            telegramSendQueueSource = null;
            renderTelegramQueueButton();
          }

          setStatus(
            '❌ ' + runtimeError.message,
            'err'
          );

          return;
        }

        if (res?.ok) {
          if (queued) {
            telegramSendQueued = false;
            telegramSendQueueSource = null;
            renderTelegramQueueButton();
          }

          setStatus(
            queued
              ? '✅ 예약 Telegram 전송!'
              : '✅ Telegram 전송!',
            'ok'
          );

          refreshAutoReturnRouteStatus();

          return;
        }

        const errorMessage =
          res?.error || '실패';

        const displayedError =
          SITE === 'chatgpt' &&
          /AI 응답을 찾을 수 없어요/.test(
            errorMessage
          ) &&
          window.__ctbLastResponseDiagnostic
            ? window.__ctbLastResponseDiagnostic
            : errorMessage;

        if (
          queued &&
          telegramSendQueued &&
          /아직\s*답변\s*중/.test(
            errorMessage
          )
        ) {
          setStatus(
            '⏱ 완료 확인 중...'
          );

          setTimeout(
            function() {
              if (
                !telegramSendQueued ||
                telegramSendQueueSending
              ) {
                return;
              }

              sendAiResponseToTelegram({
                queued: true,
                sourceAi:
                  telegramSendQueueSource,
                autoSend:
                  telegramSendQueueAutoSend,
                autoReturn:
                  telegramSendQueueAutoReturn
              });
            },
            1500
          );

          return;
        }

        if (queued) {
          telegramSendQueued = false;
          telegramSendQueueSource = null;
          renderTelegramQueueButton();
        }

      setStatus(
        '❌ ' + displayedError,
        'err'
      );
      }
    );
  }

  // ── AI → Telegram ──
  btn1.addEventListener(
    'click',
    function() {
      if(direct44.blocked()){setStatus('VM 직접 자동화 사용 중','err');return;}
      if (ctbInitialButtonRequest) {
        const request = ctbInitialButtonRequest;

        ctbInitialButtonRequest = null;

        sendAiResponseToTelegram({
          sourceAi: getSelectedAISource(),
          autoSend: true,
          autoReturn: true,
          queued: false,
          initialRun: request
        });

        return;
      }

      if (telegramSendQueued) {
        cancelTelegramSendQueue(
          '예약 취소됨'
        );

        return;
      }

      const autoSend =
        autoCheck.checked;

      const autoReturn =
        autoReturnCheck.checked;

      const sourceAi = getSelectedAISource();

      if (!sourceAi) {
        setStatus('❌ 선택한 AI 탭을 찾을 수 없습니다.', 'err');
        return;
      }

      if (isCurrentPageAI) {
        let currentlyStreaming =
          _streaming;

        try {
          currentlyStreaming =
            !!isStreaming();
        } catch (e) {
          currentlyStreaming =
            _streaming;
        }

        if (currentlyStreaming) {
          queueTelegramSend(
            sourceAi,
            autoSend,
            autoReturn
          );

          return;
        }

        sendAiResponseToTelegram({
          sourceAi: sourceAi,
          autoSend: autoSend,
          autoReturn: autoReturn,
          queued: false
        });

        return;
      }

      setBtnsDisabled(true);

      setStatus(
        '⏳ 상태 확인 중...'
      );

      chrome.runtime.sendMessage(
        {
          action: 'checkAiTabStreaming',
          sourceAiTabId: sourceAi.id,
          sourceAiUrl: sourceAi.url,
          sourceAiTitle: sourceAi.title
        },
        function(res) {
          setBtnsDisabled(false);

          const runtimeError =
            chrome.runtime.lastError;

          if (runtimeError) {
            setStatus(
              '❌ ' +
              runtimeError.message,
              'err'
            );

            return;
          }

          if (!res || !res.ok) {
            setStatus(
              '❌ ' +
              (
                res?.error ||
                'AI 상태를 확인할 수 없어요.'
              ),
              'err'
            );

            return;
          }

          if (res.streaming) {
            queueTelegramSend(
              {
                id: res.tabId,
                url: res.url || sourceAi.url,
                title: res.title || sourceAi.title
              },
              autoSend,
              autoReturn
            );

            return;
          }

          sendAiResponseToTelegram({
            sourceAi: {
              id: res.tabId,
              url: res.url || sourceAi.url,
              title: res.title || sourceAi.title
            },
            autoSend: autoSend,
            autoReturn: autoReturn,
            queued: false
          });
        }
      );
    }
  );

  // ── 위젯 스위치 ──
  panel.querySelector('#ctb-ai-switch').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleOtherWidget();
  });

  // ── AI 작성 중 감지 ──
  var _streaming = false;
  var _prevStreaming = null;
  var _streamingCheckBusy = false;
  var _streamingFalseSince = 0;
  const STREAMING_COMPLETE_STABLE_MS = 3000;

  function applyStreamingPanelState(streaming) {
    _streaming = streaming;

    const setStreamingStatus = (message) => {
      if (
        SITE === 'chatgpt' &&
        !telegramSendQueued
      ) {
        const route =
          ctbSelectAutomationRoute(ctbAutomationRoutes);

        if (
          statusEl.classList.contains('err') ||
          [
            'sending',
            'awaiting_job',
            'awaiting_result',
            'collecting_result',
            'delivering',
            'awaiting_gpt',
            'chain_dispatching'
          ].includes(route?.status) && (streaming || statusEl.textContent !== '⏳ 작성 중...')
        ) {
          return;
        }
      }

      setStatus(message);
    };

    if (streaming) {
      if (telegramSendQueued) {
        setStreamingStatus(
          '⏱ Telegram 전송 예약됨'
        );
      } else {
        setStreamingStatus(
          '⏳ 작성 중...'
        );
      }

      panel.style.background = '#ffffff';
      panel.style.borderColor = '#d0d0d0';

      return;
    }

    if (telegramSendQueued) {
      setStreamingStatus(
        '⏳ 예약 전송 준비...'
      );
    } else {
      if (
        ctbChainWatcher.active &&
        !ctbChainWatcher.sending
      ) {
        setStreamingStatus('⏳ 다음 /run 대기 중');
      } else {
        setStreamingStatus('✅ 완료');
      }
    }

    panel.style.background = '#1a1a2e';
    panel.style.borderColor = '#3a3a5c';
  }

  function updateStreamingState(streaming) {
    const rawStreaming = !!streaming;
    const now = Date.now();

    if (rawStreaming) {
      _streamingFalseSince = 0;
    } else if (_prevStreaming === true && (SITE !== 'chatgpt' || telegramSendQueued)) {
      if (!_streamingFalseSince) {
        _streamingFalseSince = now;
        return;
      }

      if (now - _streamingFalseSince < STREAMING_COMPLETE_STABLE_MS) {
        return;
      }
    } else {
      _streamingFalseSince = 0;
    }

    const nextStreaming = rawStreaming;
    const wasStreaming = _prevStreaming === true;

    if (nextStreaming === _prevStreaming) return;

    _prevStreaming = nextStreaming;
    applyStreamingPanelState(nextStreaming);

    if (wasStreaming && !nextStreaming) {
      const bridgeAiNotifyHost = String(location.hostname || '');
      const bridgeAiNotifyIsAiPage =
        bridgeAiNotifyHost === 'chatgpt.com' ||
        bridgeAiNotifyHost === 'chat.openai.com' ||
        bridgeAiNotifyHost === 'claude.ai' ||
        bridgeAiNotifyHost === 'gemini.google.com';

      const bridgeAiNotifyNow = Date.now();
      const bridgeAiNotifyLastAt =
        Number(updateStreamingState.__bridgeAiNotifyLastAt || 0);

      if (
        bridgeAiNotifyIsAiPage &&
        bridgeAiNotifyNow - bridgeAiNotifyLastAt >= 10000 &&
        typeof chrome !== 'undefined' &&
        chrome.runtime &&
        chrome.runtime.sendMessage
      ) {
        updateStreamingState.__bridgeAiNotifyLastAt = bridgeAiNotifyNow;

        setTimeout(() => {
          chrome.runtime.sendMessage({
            action: 'bridgeNotifyComplete',
            type: 'ai',
            title: 'AI 응답 완료',
            message: 'AI 응답 생성이 완료되었습니다. 클릭하면 해당 탭으로 이동합니다.'
          }, () => {
            void chrome.runtime.lastError;
          });
        }, 350);
      }

      if (
        telegramSendQueued &&
        !telegramSendQueueSending
      ) {
        const queuedSourceAi =
          telegramSendQueueSource;

        const queuedAutoSend =
          telegramSendQueueAutoSend;

        const queuedAutoReturn =
          telegramSendQueueAutoReturn;

        setTimeout(
          function() {
            if (
              !telegramSendQueued ||
              telegramSendQueueSending
            ) {
              return;
            }

            sendAiResponseToTelegram({
              queued: true,
              sourceAi:
                queuedSourceAi,
              autoSend:
                queuedAutoSend,
              autoReturn:
                queuedAutoReturn
            });
          },
          350
        );
      }
    }
  }

  let initialAutoConfig = null;
  let initialAutoConfigStatus = 'loading';
  let initialAutoConfigRetryAt = 0;
  let initialAutoConfigRevision = 0;
  let initialAutoBusy = false;
  let initialAutoCandidate = null;
  let ctbInitialAutoDiagnostic = '';
  let ctbInitialAutoLastFailure = null;
  let ctbInitialButtonRequest = null;
  let ctbInitialAppliedEpoch = '';

  function ctbInitialButtonSnapshot() {
    const context =
      chatgpt_getLatestAssistantContext();

    const key =
      context?.turn?.getAttribute('data-turn-key') ||
      context?.message?.getAttribute('data-message-id') ||
      context?.assistant?.getAttribute('data-message-id') ||
      context?.turn?.getAttribute('data-message-id') ||
      '';

    const run = ctbReadLatestButtonRun();

    return {
      key,
      run,
      signature: run
        ? run.text.length + ':' +
          telegram_cacheHashText(run.text)
        : ''
    };
  }

  function ctbInitialButtonIsNew(state, latest) {
    if (
      !latest.run ||
      latest.signature === state.signature
    ) {
      return false;
    }

    return (
      state.sawStreaming === true ||
      !!(
        state.key &&
        latest.key &&
        state.key !== latest.key
      )
    );
  }

  function ctbLoadInitialAutoConfig() {
    const revision = initialAutoConfigRevision;
    initialAutoConfigRetryAt = Date.now();

    chrome.storage.local.get(CTB_INITIAL_AUTO_KEY, function(result) {
      const error = chrome.runtime.lastError;
      if (revision !== initialAutoConfigRevision) return;

      initialAutoConfigStatus = error ? 'error' : 'ready';
      initialAutoConfig = error ? null : result?.[CTB_INITIAL_AUTO_KEY] || null;
    });
  }

  if (SITE === 'chatgpt') {
    ctbLoadInitialAutoConfig();

    chrome.storage.onChanged.addListener(
      function(changes, area) {
        if (
          area === 'local' &&
          changes[CTB_INITIAL_AUTO_KEY]
        ) {
          initialAutoConfigRevision++;
          initialAutoConfigStatus = 'ready';

          initialAutoConfig =
            changes[CTB_INITIAL_AUTO_KEY].newValue ||
            null;

          initialAutoCandidate = null;
        }
      }
    );
  }

  async function ctbCheckInitialAutoRun(streaming) {
    if(direct44.blocked()){initialAutoCandidate=null;return;}
    const config = initialAutoConfig;

    if (
      SITE !== 'chatgpt' ||
      config?.enabled !== true
    ) {
      ctbInitialAppliedEpoch = '';
      ctbInitialBaselineNeeded = true;
      initialAutoCandidate = null;
      ctbInitialAutoDiagnostic = '';
      return;
    }

    if (
      !config.epoch ||
      !ctbGptTabSettingsReady ||
      ctbPanelSenderTabId <= 0
    ) {
      ctbInitialAutoDiagnostic = ctbGptSettingsError || '설정 확인 중';
      return;
    }

    if (!ctbGptConversationSettings) {
      ctbInitialBaselineNeeded = true;
      initialAutoCandidate = null;
      ctbInitialAutoDiagnostic = '이 대화의 자동전송 설정 없음';
      return;
    }

    if (Object.keys(ctbPendingGptSettings).length) {
      ctbInitialAutoDiagnostic = '이 대화의 자동전송 설정 저장 중';
      return;
    }

    if (!autoCheck.checked || !autoReturnCheck.checked) {
      ctbInitialBaselineNeeded = true;
      ctbInitialAutoDiagnostic = !autoCheck.checked
        ? '이 대화의 자동전송 꺼짐'
        : '이 대화의 자동회신 꺼짐';
      initialAutoCandidate = null;
      return;
    }

    if (ctbInitialAppliedEpoch !== config.epoch) {
      ctbInitialAppliedEpoch = config.epoch;
      ctbInitialBaselineNeeded = true;
      ctbInitialAutoLastFailure = null;
    }

    if (initialAutoBusy) return;

    const url =
      normalizeAutoReturnConversationUrl(location.href).replace(/\/$/, '');

    if (
      !chatgpt_getInputEl() ||
      !/(?:^|\/)c\/[a-zA-Z0-9-]+\/?$/
        .test(location.pathname)
    ) return;

    const latest = ctbInitialButtonSnapshot();
    let state = ctbReadInitialAutoCheckpoint();

    const baseline = () => ({
      version: 2,
      epoch: config.epoch,
      url,
      key: latest.key,
      signature: latest.signature,
      sawStreaming: !!streaming
    });

    if (
      ctbInitialBaselineNeeded ||
      state?.version !== 2 ||
      state.epoch !== config.epoch ||
      state.url !== url
    ) {
      ctbInitialBaselineNeeded = !ctbSaveInitialAutoCheckpoint(baseline());
      initialAutoCandidate = null;
      ctbInitialAutoDiagnostic = ctbInitialBaselineNeeded
        ? '감지 기준 저장 실패'
        : '새 답변 대기 중';
      return;
    }

    const pendingGpt=ctbSelectAutomationRoute(
      ctbAutomationRoutes
    );
    if (
      (pendingGpt?.status==='awaiting_gpt' &&
       pendingGpt.phase==='waiting_gpt_response' &&
       pendingGpt.chainEnabled===true) ||
      ctbChainWatcher.active ||
      telegramSendQueued ||
      telegramSendQueueSending
    ) {
      ctbSaveInitialAutoCheckpoint(baseline());
      initialAutoCandidate = null;
      ctbInitialAutoDiagnostic = '기존 자동 왕복 진행 중';
      return;
    }

    if (streaming) {
      if (!state.sawStreaming) {
        ctbSaveInitialAutoCheckpoint({
          ...state,
          sawStreaming: true
        });
      }

      initialAutoCandidate = null;
      ctbInitialAutoDiagnostic = 'GPT 작성 중';
      return;
    }

    if (
      !state.key &&
      latest.key &&
      !state.sawStreaming
    ) {
      ctbSaveInitialAutoCheckpoint(baseline());
      return;
    }

    if (
      btn1.disabled ||
      chatgpt_pasteInput.__busy ||
      refreshRequestBusy
    ) {
      initialAutoCandidate = null;
      return;
    }

    if (!ctbInitialButtonIsNew(state, latest)) {
      initialAutoCandidate = null;
      ctbInitialAutoDiagnostic =
        ctbInitialAutoLastFailure?.message ||
        '새 /run 대기 중';
      return;
    }

    if (
      initialAutoCandidate?.text !== latest.run.text ||
      initialAutoCandidate.url !== url ||
      initialAutoCandidate.epoch !== config.epoch
    ) {
      initialAutoCandidate = {
        text: latest.run.text,
        url,
        epoch: config.epoch,
        since: Date.now()
      };

      ctbInitialAutoDiagnostic = '/run 감지 완료';
      return;
    }

    if (
      Date.now() - initialAutoCandidate.since < 3000
    ) return;

    if (!ctbSaveInitialAutoCheckpoint({
      ...baseline(),
      sawStreaming: false
    })) {
      note12('저장');ctbInitialAutoDiagnostic = '감지 기준 저장 실패';
      return;
    }

    initialAutoCandidate = null;
    initialAutoBusy = true;
    ctbInitialAutoLastFailure = null;

    ctbInitialButtonRequest = {
      epoch: config.epoch,
      conversationUrl: url,
      userKey: 'auto-button-v1',
      expectedText: latest.run.text
    };

    ctbInitialAutoDiagnostic = 'Telegram 자동전송 중';

    btn1.click();
  }

  let refreshConfig = null;
  let refreshRevision = 0;
  let refreshRequestBusy = false;
  let refreshRetryAt = 0;

  function ctbLocalRefreshSafe() {
    return (
      !initialAutoBusy &&
      !initialAutoCandidate &&
      !telegramSendQueued &&
      !telegramSendQueueSending &&
      !ctbChainWatcher.sending &&
      !ctbChainWatcher.candidateRoot &&
      !btn1.disabled &&
      !document.getElementById('ctb-tg-btn2')?.disabled &&
      ctbGptRefreshComposerSafe()
    );
  }

  function ctbRefreshConfigMatches(config) {
    return (
      SITE === 'chatgpt' &&
      config?.enabled === true &&
      !!config.epoch &&
      ctbPanelSenderTabId > 0
    );
  }

  if (SITE === 'chatgpt') {
    const revision = refreshRevision;

    chrome.storage.local.get(
      CTB_GPT_REFRESH_KEY,
      function(result) {
        if (
          !chrome.runtime.lastError &&
          revision === refreshRevision
        ) {
          refreshConfig =
            result?.[CTB_GPT_REFRESH_KEY] || null;
        }
      }
    );

    chrome.storage.onChanged.addListener(
      function(changes, area) {
        if (
          area === 'local' &&
          changes[CTB_GPT_REFRESH_KEY]
        ) {
          refreshRevision++;
          refreshConfig =
            changes[CTB_GPT_REFRESH_KEY].newValue || null;
          refreshRetryAt = 0;
        }
      }
    );

    chrome.runtime.onMessage.addListener(
      function(msg, sender, sendResponse) {
        if (msg.action === 'ctbGptRefreshProbe') {
          sendResponse({
            ok: ctbGptRefreshDomReady(),
            documentId: ctbGptRefreshDocumentId,
            conversationUrl:
              normalizeAutoReturnConversationUrl(location.href)
          });

          return true;
        }

        if (msg.action !== 'ctbCommitGptRefresh') return;

        const config = refreshConfig;

        if (
          !ctbRefreshConfigMatches(config) ||
          msg.epoch !== config.epoch ||
          msg.documentId !== ctbGptRefreshDocumentId ||
          msg.conversationUrl !==
            normalizeAutoReturnConversationUrl(location.href) ||
          !ctbLocalRefreshSafe() ||
          (
            ctbChainWatcher.active &&
            ctbChainWatcher.token !== msg.chainToken
          )
        ) {
          sendResponse({ok:false});
          return true;
        }

        const now = Date.now();
        const checkpoint = ctbReadRefreshCheckpoint();

        if (
          checkpoint?.epoch !== config.epoch ||
          !Number.isFinite(checkpoint.nextAt) ||
          checkpoint.nextAt > now
        ) {
          sendResponse({ok:false});
          return true;
        }

        const next = ctbGetRefreshCheckpoint(
          config, null, now
        );

        if (!ctbSaveRefreshCheckpoint(next)) {
          sendResponse({ok:false});
          return true;
        }

        sendResponse({
          ok: true,
          documentId: ctbGptRefreshDocumentId
        });

        ctbDiagEvent('refresh','commit');
        location.reload();
        return true;
      }
    );
  }

  async function ctbCheckGptRefresh() {
    const config = refreshConfig;

    if (
      !ctbRefreshConfigMatches(config) ||
      refreshRequestBusy
    ) {
      return;
    }

    const now = Date.now();
    const previous = ctbReadRefreshCheckpoint();

    const checkpoint = ctbGetRefreshCheckpoint(
      config, previous, now
    );

    if (
      previous !== checkpoint &&
      !ctbSaveRefreshCheckpoint(checkpoint)
    ) {
      return;
    }

    if (
      now < checkpoint.nextAt ||
      now < refreshRetryAt ||
      !ctbLocalRefreshSafe()
    ) {
      return;
    }

    refreshRequestBusy = true;
    refreshRetryAt = now + 15000;

    try {
      await chrome.runtime.sendMessage({
        action: 'ctbRequestGptRefresh',
        epoch: config.epoch,
        documentId: ctbGptRefreshDocumentId,
        conversationUrl:
          normalizeAutoReturnConversationUrl(location.href)
      });
    } catch {
      // 전송 재시도 없음.
    } finally {
      refreshRequestBusy = false;
    }
  }

  function ctbNotifyAutomationIssue(route, issue) {
    if (!route?.routeId || !issue) return;

    const key =
      'ctb_automation_notice_v1_' + route.routeId;

    try {
      if (sessionStorage.getItem(key) === issue) {
        return;
      }

      // 알림 요청 전에 저장하여 새로고침 후 중복 차단.
      sessionStorage.setItem(key,issue);
    } catch {
      return;
    }

    chrome.runtime.sendMessage({
      action:'bridgeNotifyComplete',
      type:'ai',
      title:'자동화 상태 확인 필요',
      message:'GPT ↔ Telegram 자동화 상태를 확인해주세요.'
    },function() {
      void chrome.runtime.lastError;
    });
  }

  function ctbRenderAutomationInfo(streaming) {
    if (SITE !== 'chatgpt') return;

    if (ctbEnableConversationButton) {
      ctbEnableConversationButton.style.display =
        !direct44.blocked() && ctbGptTabSettingsReady && ctbGptConversationKey && !ctbGptConversationSettings
          ? ''
          : 'none';
      ctbEnableConversationButton.disabled =
        Object.keys(ctbPendingGptSettings).length > 0;
    }

    const el = panel.querySelector('#ctb-automation-info');

    if (!el) return;

    const route =
      ctbSelectAutomationRoute(ctbAutomationRoutes);

    const initialEnabled =
      initialAutoConfig?.enabled === true;

    const initialTarget =
      initialEnabled &&
      ctbPanelSenderTabId > 0;

    const refreshEnabled =
      refreshConfig?.enabled === true;

    const refreshTarget =
      ctbRefreshConfigMatches(refreshConfig);

    const relevantRoute = [
      'sending',
      'awaiting_job',
      'awaiting_result',
      'collecting_result',
      'delivering',
      'awaiting_gpt',
      'chain_dispatching',
      'ambiguous',
      'delivery_failed'
    ].includes(route?.status);

    if (
      initialAutoConfigStatus === 'ready' &&
      !ctbGptConversationKey &&
      !initialTarget &&
      !refreshTarget &&
      !relevantRoute &&
      !initialEnabled &&
      !refreshEnabled &&
      !autoReturnCheck.checked
    ) {
      el.style.display = 'none';
      return;
    }

    const now = Date.now();
    const ready = ctbGptRefreshDomReady();

    if (ready) {
      ctbAutomationLastLocalHealthyAt = now;
    }

    const health = ctbGetAutomationHealth(
      route,
      now,
      {
        streaming:!!streaming,
        ready,
        chainActive:
          ctbChainWatcher.active &&
          ctbChainWatcher.token === route?.token,
        lastHealthyAt:ctbAutomationLastLocalHealthyAt
      }
    );

    const lines = [];

    lines.push(
      direct44.blocked() ? 'VM 직접 자동화 사용 중' : initialAutoConfigStatus === 'error'
        ? '자동 감지 설정 읽기 실패 · 재확인 중'
        : initialAutoConfigStatus === 'loading'
          ? '자동 감지 설정 확인 중'
          : initialEnabled
            ? '자동 감지 ON · 설정된 대화'
            : '전역 자동 감지 OFF'
    );

    if (!initialEnabled && ctbGptSettingsError) {
      lines.push(ctbGptSettingsError);
    }

    if (
      initialEnabled &&
      ctbInitialAutoDiagnostic
    ) {
      lines.push(ctbInitialAutoDiagnostic);
    }

    if (refreshTarget) {
      const minutes =
        Number(refreshConfig.minutes || 3);

      lines.push(
        '자동 새로고침 ON · ' + minutes + '분'
      );

      const checkpoint =
        ctbReadRefreshCheckpoint();

      if (
        checkpoint?.epoch === refreshConfig.epoch &&
        Number.isFinite(checkpoint.nextAt)
      ) {
        if (refreshRequestBusy) {
          lines.push('새로고침 준비/확인 중');
        } else if (checkpoint.nextAt > now) {
          lines.push(
            '다음 새로고침 ' +
            ctbAutomationCountdown(
              checkpoint.nextAt - now
            )
          );
        } else {
          lines.push(
            ctbLocalRefreshSafe()
              ? '새로고침 실행 대기'
              : '새로고침 보류 · 작업 보호'
          );
        }
      }
    } else {
      lines.push(
        refreshEnabled
          ? '자동 새로고침 · 탭 확인 대기'
          : '자동 새로고침 OFF'
      );
    }

    lines.push(health.text);

    if (health.lastHealthyAt > 0) {
      lines.push(
        '마지막 정상 확인 ' +
        new Date(health.lastHealthyAt)
          .toLocaleTimeString('ko-KR',{
            hour12:false
          })
      );
    } else if (relevantRoute) {
      lines.push('마지막 정상 확인 · 미확인');
    }

    const text = lines.join('\n');

    if (text !== ctbAutomationLastText) {
      el.textContent = text;
      ctbAutomationLastText = text;
    }

    el.style.display = 'block';
    el.style.color = (
      health.issue ||
      (initialEnabled && !autoCheck.checked) ||
      (initialEnabled && ctbInitialAutoLastFailure)
    )
      ? '#ef4444'
      : '#8888cc';

    if (health.issue) {
      ctbNotifyAutomationIssue(route,health.issue);
    } else if (
      route?.routeId &&
      ![
        'telegram_watch_failed'
      ].includes(route.phase)
    ) {
      try {
        sessionStorage.removeItem(
          'ctb_automation_notice_v1_' + route.routeId
        );
      } catch {}
    }
  }

  let ctbTabInitLastRetryAt = 0;

  function ctbRetryGptTabInitialization() {
    if (SITE !== 'chatgpt') return;

    ctbSyncGptConversation();
    const now = Date.now();

    if (initialAutoConfigStatus !== 'ready' && now - initialAutoConfigRetryAt >= 5000) {
      ctbLoadInitialAutoConfig();
    }

    if (ctbGptTabSettingsReady) return;

    if (now - ctbTabInitLastRetryAt < 5000) {
      return;
    }

    ctbTabInitLastRetryAt = now;

    if (ctbPanelSenderTabId <= 0) {
      ctbResolvePanelSenderTabId();
    } else {
      ctbLoadGptTabSettings();
    }
  }

  function checkStreaming() {
    if (isCurrentPageAI) {
      var localStreaming = false;
      try {
        localStreaming = isStreaming();
        if (SITE === 'chatgpt') {
          ctbTrackRefreshIdle(localStreaming);
        }
      } catch (e) {
        localStreaming = false;
        if (SITE === 'chatgpt') {
          ctbTrackRefreshIdle(true);
        }
      }
      updateStreamingState(localStreaming);

      if (SITE === 'chatgpt') {
        ctbRetryGptTabInitialization();
        ctbCheckInitialAutoRun(localStreaming).catch(()=>note12('스캔'));
        ctbCheckGptRefresh().catch(function() {});
        try {

try{
 const p=location.pathname,k=telegram_cacheHashText(p)
 const t=document.title,b=t.replace(/ \[AI-TG 감지 (?:ON|OFF|탭OFF|대기|미확인) · 자동갱신 [-0-9 :]+ · 최근오류 [가-힣A-Za-z-]+\]$/,'')
 let v=b
 if(b&&/\/c\/[\w-]+\/?$/.test(p)){
 const a=!initialAutoConfig?'미확인':!initialAutoConfig.enabled?'OFF':!(initialAutoConfig.epoch&&ctbGptTabSettingsReady&&ctbPanelSenderTabId>0)?'대기':autoCheck.checked&&autoReturnCheck.checked?'ON':'탭OFF'
 const e=errors12[Number(sessionStorage.getItem('tg12e'+k)??-1)]??'-'
 const r=Number(sessionStorage['tg12r'+k])
 const d=r>1e12&&r<5e12?new Date(r+32400000).toISOString().slice(5,16).replace('T',' '):'-'
 v+=' [AI-TG 감지 '+a+' · 자동갱신 '+d+' · 최근오류 '+e+']'
 }
 if(chrome.runtime.id&&v!==t)document.title=v
}catch{}
          ctbRenderAutomationInfo(localStreaming);
        } catch {}
      }

      return;
    }

    if (_streamingCheckBusy) return;
    _streamingCheckBusy = true;

    var selectedAiSource =
      telegramSendQueued && telegramSendQueueSource
        ? telegramSendQueueSource
        : getSelectedAISource();
    var selectedAiTabId = selectedAiSource?.id || null;
    console.log('[AI-STREAM-REMOTE] selectedAiTabId=', selectedAiTabId, 'aiSourceTarget=', aiSourceTarget ? aiSourceTarget.id : null);

    try {
      chrome.runtime.sendMessage({
        action: 'checkAiTabStreaming',
        sourceAiTabId: selectedAiTabId,
        sourceAiUrl: selectedAiSource?.url || '',
        sourceAiTitle: selectedAiSource?.title || ''
      }, function(res) {
        var runtimeError = chrome.runtime.lastError;

        _streamingCheckBusy = false;

        if (runtimeError) {
          console.log('[AI-STREAM-REMOTE-ERR]', runtimeError.message);
          return;
        }

        console.log('[AI-STREAM-REMOTE-RES]', res);

        if (!res || !res.ok) {
          return;
        }

        updateStreamingState(!!res.streaming);
      });
    } catch (e) {
      console.log('[AI-STREAM-REMOTE-THROW]', e && e.message ? e.message : e);
      _streamingCheckBusy = false;
    }
  }

  checkStreaming();
  setInterval(checkStreaming, 1500);

  syncBridgeTargetPickerVisibility();
}

// ────────────────────────────────────────
// TG 위젯 (TG→AI 전용)
// ────────────────────────────────────────
function injectTGWidget() {
  if (document.getElementById('ctb-tg-panel')) return;

  // CSS 주입 (최초 1회)
  if (!document.getElementById('ctb-bridge-style')) {
    const style = document.createElement('style');
    style.id = 'ctb-bridge-style';
    style.textContent = PANEL_STYLES;
    document.head.appendChild(style);
  }

  const panel = document.createElement('div');
  panel.id = 'ctb-tg-panel';
  panel.innerHTML = `
    <div id="ctb-tg-title">
      <span id="ctb-tg-title-text">📥 → AI</span>
      <div id="ctb-tg-controls">
        <button id="ctb-tg-minimize" title="최소화">−</button>
        <button id="ctb-tg-refresh" title="새로고침">↺</button>
        <button id="ctb-tg-close" title="닫기">✕</button>
      </div>
    </div>
    <div id="ctb-body">
      <button id="ctb-tg-btn2" class="ctb-btn">📥 → GPT</button>
      <div id="ctb-tgmode-row">
        <button id="ctb-tgmode-all" class="ctb-mode-btn ctb-mode-active">답변전체</button>
        <button id="ctb-tgmode-last" class="ctb-mode-btn">마지막2개</button>
      </div>
      <button id="ctb-report-probe-copy" class="ctb-btn" style="display:none">📋 수집 후보 복사</button>
      <select id="ctb-ai-select" style="width:100%;margin-bottom:5px;padding:2px;font-size:9px;background:#2a2a55;color:#a78bfa;border:1px solid #3a3a5c;border-radius:5px;"><option value="">탭 목록 받는 중...</option></select>
      <div id="ctb-tg-current-tab-label" style="display:none;width:100%;margin-bottom:5px;padding:3px 4px;font-size:9px;background:#2a2a55;color:#a78bfa;border:1px solid #3a3a5c;border-radius:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div><label id="ctb-tg-autosend-label" style="display:flex !important;align-items:center;gap:4px;margin-top:2px;cursor:pointer">
        <input type="checkbox" id="ctb-tg-autosend" checked style="width:13px;height:13px;opacity:1;display:inline;flex-shrink:0;position:static;appearance:auto;accent-color:#2AABEE" />
        <span>전송까지 자동으로</span>
      </label>
      <button id="ctb-tg-switch" class="ctb-switch-btn">🔁 위젯 전환</button>
      <div id="ctb-status"></div>
      <div id="ctb-report-job-list" style="display:none"></div>
    </div>
    <span class="ctb-runtime-build">확장 ${CTB_RUNTIME_BUILD}</span>
  `;

  document.body.appendChild(panel);

  panel.dataset.ctbUiState =
    'normal';

  panel.dataset.ctbRouteVisible =
    'false';

  makeDraggable(
    panel,
    '#ctb-tg-title',
    'widgetPos_tg'
  );

  // ── 최소화/복원 ──
  let isMinimized = false;

  const bodyEl =
    panel.querySelector(
      '#ctb-body'
    );

  const controlsEl =
    panel.querySelector(
      '#ctb-tg-controls'
    );

  const titleTextEl =
    panel.querySelector(
      '#ctb-tg-title-text'
    );

  const titleEl =
    panel.querySelector(
      '#ctb-tg-title'
    );

  function applyTGMinimizedVisual() {
    isMinimized = true;

    bodyEl.style.display =
      'none';

    controlsEl.style.display =
      'none';

    panel.style.setProperty(
      'width',
      '36px',
      'important'
    );

    panel.style.height =
      '36px';

    panel.style.setProperty(
      'border-radius',
      '50%',
      'important'
    );

    panel.style.setProperty(
      'padding',
      '0',
      'important'
    );

    panel.style.justifyContent =
      'center';

    panel.style.alignItems =
      'center';

    panel.style.cursor =
      'pointer';

    titleEl.style.marginBottom =
      '0';

    titleEl.style.cursor =
      'pointer';

    titleTextEl.style.fontSize =
      '18px';

    titleTextEl.textContent =
      '📥';
  }

  function applyTGNormalVisual() {
    isMinimized = false;

    bodyEl.style.display =
      '';

    controlsEl.style.display =
      '';

    panel.style.setProperty(
      'width',
      '110px',
      'important'
    );

    panel.style.height =
      '';

    panel.style.setProperty(
      'border-radius',
      '12px',
      'important'
    );

    panel.style.setProperty(
      'padding',
      '9px 10px',
      'important'
    );

    panel.style.justifyContent =
      '';

    panel.style.alignItems =
      '';

    panel.style.cursor =
      '';

    titleEl.style.marginBottom =
      '7px';

    titleEl.style.cursor =
      'grab';

    titleTextEl.style.fontSize =
      '10px';

    titleTextEl.textContent =
      '📥 → AI';
  }

  panel.__ctbApplyVisualState =
    function(state) {
      if (state === 'minimized') {
        applyTGMinimizedVisual();
      } else {
        applyTGNormalVisual();
      }
    };

  panel
    .querySelector(
      '#ctb-tg-minimize'
    )
    .addEventListener(
      'click',
      function(e) {
        e.stopPropagation();

        setPanelUiState(
          panel,
          'widgetUiState_tg',
          'minimized',
          true
        );
      }
    );

  let tgPanelRefreshBusy = false;

  panel.querySelector('#ctb-tg-refresh')
    .addEventListener('click', function(e) {
      e.stopPropagation();

      if (tgPanelRefreshBusy) return;

      tgPanelRefreshBusy = true;

      const refreshButton = e.currentTarget;
      refreshButton.disabled = true;
      setStatus('↺ 새로고침 중...');

      const finish = function(ok, message) {
        tgPanelRefreshBusy = false;
        refreshButton.disabled = false;

        if (!ok) {
          setStatus(
            message || '❌ 패널 정보 새로고침 실패',
            'err'
          );
        }
      };

      runBridgeRefreshHandler(
        'tgTarget',
        function(targetOk) {
          if (targetOk !== true) {
            finish(false);
            return;
          }

          try {
            chrome.storage.local.get(
              [
                'bridge_tgmode',
                'bridge_autosend_tg'
              ],
              function(settings) {
                const storageError =
                  chrome.runtime.lastError;

                if (storageError) {
                  finish(false);
                  return;
                }

                try {
                  applyTGMode(
                    settings?.bridge_tgmode === 'last'
                      ? 'last'
                      : 'all'
                  );

                  autoCheck.checked =
                    settings?.bridge_autosend_tg !== false;

                  syncBridgeTargetPickerVisibility();

                  // 기존 Observer를 재사용한다.
                  telegram_ensureAnswerBatchObserver();
                  telegram_captureAnswerBatch();

                  if (
                    typeof panel.__ctbApplyVisualState ===
                      'function'
                  ) {
                    panel.__ctbApplyVisualState(
                      normalizePanelUiState(
                        panel.dataset.ctbUiState
                      )
                    );
                  }

                  syncPanelDisplay(panel);

                  if (ctbReportProbe.status !== 'idle') {
                    // 작업 감지 상태와 기존 후보 복사 상태를
                    // 현재 표시 그대로 유지하며 다시 반영한다.
                    ctbReportProbeShow(
                      statusEl?.textContent || '',
                      statusEl?.className || ''
                    );
                  } else {
                    setStatus(
                      '↺ 패널 정보 새로고침 완료',
                      'ok'
                    );
                  }

                  ctbRecoverPanelAfterRefresh(
                    setStatus,finish
                  );
                } catch (error) {
                  finish(false);
                }
              }
            );
          } catch (error) {
            finish(false);
          }
        }
      );
    });

  panel.addEventListener(
    'click',
    function() {
      if (
        panel.dataset.ctbUiState ===
        'minimized'
      ) {
        setPanelUiState(
          panel,
          'widgetUiState_tg',
          'normal',
          true
        );
      }
    }
  );

  panel
    .querySelector(
      '#ctb-tg-close'
    )
    .addEventListener(
      'click',
      function(e) {
        e.stopPropagation();

        setPanelUiState(
          panel,
          'widgetUiState_tg',
          'closed',
          true
        );
      }
    );

  // ── AI 탭 동적 선택 ──
  const SITE_COLORS = { chatgpt: '#10A37F', claude: '#D97757', gemini: '#EA4335' };
  let aiTarget = null;
  const aiSelect = panel.querySelector('#ctb-ai-select');
  const tgCurrentTabLabel = panel.querySelector('#ctb-tg-current-tab-label');
  const tgBtn2 = panel.querySelector('#ctb-tg-btn2');
  const isCurrentPageAIForTG = SITE === 'chatgpt' || SITE === 'claude' || SITE === 'gemini';
  var applyAI = function(tabInfo) {
    aiTarget = tabInfo;
    var siteName = tabInfo ? (tabInfo.siteName || 'AI') : 'AI';
    tgBtn2.textContent = '\u{1F4E5} \u2192 ' + siteName;
    tgBtn2.style.background = tabInfo && SITE_COLORS[tabInfo.site] ? SITE_COLORS[tabInfo.site] : '#a78bfa';
    tgBtn2.title = tabInfo ? tabInfo.title : '';
  };
  var updateTGTargetPanelUI = function() {
    if (isCurrentPageAIForTG) {
      if (aiSelect) aiSelect.style.display = 'none';
      if (tgCurrentTabLabel) {
        var currentTitle = document.title || SITE_NAME || '현재 AI 탭';
        tgCurrentTabLabel.style.display = 'block';
        tgCurrentTabLabel.textContent = currentTitle;
        tgCurrentTabLabel.title = currentTitle;
      }
    } else {
      if (aiSelect) aiSelect.style.display = '';
      if (tgCurrentTabLabel) { tgCurrentTabLabel.style.display = 'none'; tgCurrentTabLabel.textContent = ''; tgCurrentTabLabel.title = ''; }
    }
  };

  var refreshAiTabs = function(done) {
    try {
      chrome.runtime.sendMessage({ action: 'getAiTabs' }, function(res) {
        const runtimeError = chrome.runtime.lastError;

        if (
          runtimeError ||
          !res ||
          !Array.isArray(res.tabs)
        ) {
          if (typeof done === 'function') {
            done(false);
          }
          return;
        }

        if (!res.tabs.length) {
          aiSelect.innerHTML = '<option value="">AI 탭 없음</option>';
          applyAI(null);
          updateTGTargetPanelUI();
          if (typeof done === 'function') {
            done(true);
          }
          return;
        }
        var tabs = res.tabs;
        var previousTargetId = aiTarget ? Number(aiTarget.id) : null;
        var senderTabId = res.senderTabId ? Number(res.senderTabId) : null;
        aiSelect.innerHTML = '';
        tabs.forEach(function(t) {
          var site = 'ai', siteName = 'AI';
          if (t.url.indexOf('chatgpt.com') >= 0 || t.url.indexOf('chat.openai.com') >= 0) { site = 'chatgpt'; siteName = 'ChatGPT'; }
          else if (t.url.indexOf('claude.ai') >= 0) { site = 'claude'; siteName = 'Claude'; }
          else if (t.url.indexOf('gemini.google.com') >= 0) { site = 'gemini'; siteName = 'Gemini'; }
          var o = document.createElement('option');
          o.value = String(t.id); o.textContent = t.title || siteName;
          o.title = t.title || siteName;
          o.dataset.site = site; o.dataset.siteName = siteName;
          aiSelect.appendChild(o);
        });
        var selectedTabId = null;
        if (isCurrentPageAIForTG && senderTabId && tabs.some(function(tx) { return Number(tx.id) === senderTabId; })) {
          selectedTabId = senderTabId;
        } else if (previousTargetId && tabs.some(function(tx) { return Number(tx.id) === previousTargetId; })) {
          selectedTabId = previousTargetId;
        } else {
          selectedTabId = Number(tabs[0].id);
        }
        aiSelect.value = String(selectedTabId);
        var selectedOption = Array.from(aiSelect.options).find(function(x) { return Number(x.value) === selectedTabId; });
        var selectedTab = tabs.find(function(x) { return Number(x.id) === selectedTabId; });
        if (selectedOption && selectedTab) {
          applyAI({ site: selectedOption.dataset.site, siteName: selectedOption.dataset.siteName, title: selectedTab.title || selectedOption.textContent, id: selectedTab.id });
        }
        updateTGTargetPanelUI();
        if (typeof done === 'function') {
          done(true);
        }
      });
    } catch(e) {
      aiSelect.innerHTML = '<option value="">AI 탭 오류</option>';
      applyAI(null);
      updateTGTargetPanelUI();
      if (typeof done === 'function') {
        done(false);
      }
    }
  };

  refreshAiTabs();
  registerBridgeRefreshHandler('tgTarget', refreshAiTabs);

  aiSelect.addEventListener('change', function() {
    var sel = this.options[this.selectedIndex];
    if (sel && sel.value) {
      applyAI({ site: sel.dataset.site, siteName: sel.dataset.siteName, title: sel.title || sel.textContent, id: Number(sel.value) });
    }
  });


  // ── TG→AI 모드 토글 ──
  const modAllBtn = panel.querySelector('#ctb-tgmode-all');
  const modLastBtn = panel.querySelector('#ctb-tgmode-last');
  const applyTGMode = (mode) => {
    if (mode === 'all') {
      tgCopyMode = 'all';
      modAllBtn.classList.add('ctb-mode-active');
      modLastBtn.classList.remove('ctb-mode-active');
    } else {
      tgCopyMode = 'last';
      modLastBtn.classList.add('ctb-mode-active');
      modAllBtn.classList.remove('ctb-mode-active');
    }
  };
  chrome.storage.local.get(['bridge_tgmode'], (res) => {
    if (res?.bridge_tgmode) applyTGMode(res.bridge_tgmode);
  });
  modAllBtn.addEventListener('click', () => {
    tgCopyMode = 'all'; chrome.storage.local.set({ bridge_tgmode: 'all' });
    modAllBtn.classList.add('ctb-mode-active');
    modLastBtn.classList.remove('ctb-mode-active');
  });
  modLastBtn.addEventListener('click', () => {
    tgCopyMode = 'last'; chrome.storage.local.set({ bridge_tgmode: 'last' });
    modLastBtn.classList.add('ctb-mode-active');
    modAllBtn.classList.remove('ctb-mode-active');
  });

  // ── 상태 표시 ──
  const statusEl = panel.querySelector('#ctb-status');
  const btn2 = panel.querySelector('#ctb-tg-btn2');
  const autoCheck = panel.querySelector('#ctb-tg-autosend');
  chrome.storage.local.get(['bridge_autosend_tg'], (res) => {
    if (res?.bridge_autosend_tg !== undefined) autoCheck.checked = res.bridge_autosend_tg;
  });
  autoCheck.addEventListener('change', () => {
    chrome.storage.local.set({ bridge_autosend_tg: autoCheck.checked });
  });
  const setStatus = (msg, type) => setPanelStatus(statusEl, msg, type);
  const setBtnsDisabled = (v) => setPanelBtnsDisabled([btn2], v);

  const reportProbeCopyBtn = panel.querySelector(
    '#ctb-report-probe-copy'
  );

  if (reportProbeCopyBtn) {
    reportProbeCopyBtn.addEventListener(
      'click',
      async function() {
        if (
          ctbReportProbe.status !== 'ready_detected' ||
          !ctbReportProbe.jobId ||
          !ctbReportProbe.candidates.length ||
          ctbReportProbe.chatKey !== telegram_getCurrentChatKey()
        ) {
          setStatus(
            '⚠️ 확인 가능한 후보가 없습니다.',
            'err'
          );
          return;
        }

        const candidateText =
          ctbReportProbe.candidates
            .map(function(item) {
              return item.text;
            })
            .filter(Boolean)
            .join('\n\n');

        if (!candidateText.trim()) {
          setStatus(
            '⚠️ 후보 내용이 비어 있습니다.',
            'err'
          );
          return;
        }

        try {
          await navigator.clipboard.writeText(
            candidateText
          );

          setStatus(
            '📋 후보 ' +
            ctbReportProbe.candidates.length +
            '개 복사 · ' +
            candidateText.length +
            '자',
            'ok'
          );
        } catch (error) {
          setStatus(
            '❌ 클립보드 복사 실패',
            'err'
          );
        }
      }
    );
  }

  // ── CHECKBOX 진단 ──
  const tgChk = panel.querySelector('#ctb-tg-autosend');
  if (tgChk) {
    const r = tgChk.getBoundingClientRect();
    const cs = getComputedStyle(tgChk);
    console.log('[TG-CHK] found=', !!tgChk, 'rect=', r.width, r.height, 'display=', cs.display, 'visibility=', cs.visibility, 'opacity=', cs.opacity, 'position=', cs.position);
  } else {
    console.log('[TG-CHK] NOT FOUND in panel!');
  }

  // ── Telegram → AI ──
  btn2.addEventListener('click', () => {
    const autoSend = autoCheck.checked;
    setBtnsDisabled(true);
    setStatus('⏳ 처리 중...');
    chrome.runtime.sendMessage({ action: 'telegramToAI', autoSend, tgCopyMode, aiTarget, targetTabId: isCurrentPageAIForTG ? null : (aiTarget ? aiTarget.id : null) }, (res) => {
      setBtnsDisabled(false);
      if (chrome.runtime.lastError) { setStatus(`❌ ${chrome.runtime.lastError.message}`, 'err'); return; }
      if (res?.ok) setStatus(autoSend ? '✅ AI 전송!' : '✅ AI 입력!', 'ok');
      else         setStatus(`❌ ${res?.error || '실패'}`, 'err');
    });
  });

  // ── 위젯 스위치 ──
  panel.querySelector('#ctb-tg-switch').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleOtherWidget();
  });

  syncBridgeTargetPickerVisibility();
}

// ────────────────────────────────────────
// 토큰 카운터
// ────────────────────────────────────────
function injectTokenCounter() {
  if (document.getElementById('ctb-token-counter')) return;
  const counter = document.createElement('div');
  counter.id = 'ctb-token-counter';
  document.body.appendChild(counter);

  function update() {
    const input = getInputEl();
    if (!input) { counter.textContent = ''; return; }
    const rect   = input.getBoundingClientRect();
    const text   = input.innerText || input.value || '';
    const tokens = estimateTokens(text);
    if (!text.trim()) { counter.textContent = ''; return; }
    counter.style.left = (rect.right - 65 + window.scrollX) + 'px';
    counter.style.top  = (rect.bottom - 18 + window.scrollY) + 'px';
    counter.textContent = `~${tokens} tokens`;
    counter.className = tokens > 3000 ? 'danger' : tokens > 1500 ? 'warn' : '';
  }

  document.addEventListener('input', update, true);
  setInterval(update, 800);
}

// ────────────────────────────────────────
// 메시지 리스너
// ────────────────────────────────────────
const ctbJobSlotDocumentId = crypto.randomUUID();
const ctbJobSlotTurnIds = new WeakMap();
let ctbJobSlotTurnSequence = 0;
async function ctbFinalChainVerification(msg) {
  const invalid=()=>({ok:false});

  if (SITE!=='chatgpt') return invalid();
  if (!msg?.recoveryUserKey) return invalid();
  if (!msg.snapshot) return invalid();
  if (chatgpt_isStreaming()) return invalid();
  if (chatgpt_pasteInput.__busy) return invalid();

  if (
    normalizeAutoReturnConversationUrl(location.href)!==
    msg.conversationUrl
  ) return invalid();

  if (
    msg.snapshot.documentId!==ctbJobSlotDocumentId
  ) return invalid();

  const initial=ctbGetGptUserTurnSnapshot();

  const proof=await ctbResolveGptAnchor(
    initial,{
      recoveryUserKey:msg.recoveryUserKey,
      gptProof:msg.gptProof
    }
  );

  if (!proof.key) return invalid();

  const current=ctbGetGptUserTurnSnapshot();
  const latest=current.last;

  if (!latest?.turn?.isConnected) return invalid();
  if (latest.turn!==initial.last?.turn) return invalid();
  if (latest.key!==proof.key) return invalid();
  if (latest.key!==msg.snapshot.latestUserKey)
    return invalid();

  if (
    ctbFindRecoveryAnchor(current,proof.key)!==latest
  ) return invalid();

  if (proof.value) {
    if (!ctbRecoveryBodies(latest).includes(proof.value))
      return invalid();

    if (current.entries.some(e=>
      e!==latest &&
      ctbRecoveryBodies(e).includes(proof.value)
    )) return invalid();
  }

  if (chatgpt_isStreaming()) return invalid();
  if (chatgpt_pasteInput.__busy) return invalid();

  if (
    normalizeAutoReturnConversationUrl(location.href)!==
    msg.conversationUrl
  ) return invalid();

  const verified=ctbBuildJobSlotSnapshot(
    'chain','',proof.key
  );

  if (!verified) return invalid();

  if (
    JSON.stringify(verified)!==
    JSON.stringify(msg.snapshot)
  ) return invalid();

  return {ok:true};
}

function ctbBuildJobSlotSnapshot(
  kind,userKey,verifiedAnchorKey=''
) {
  if (SITE === 'telegram' || isStreaming()) return null;

  let text = '';
  let turnId = '';
  let latestUserKey = '';

  if (SITE === 'chatgpt') {
    const context = chatgpt_getLatestAssistantContext();
    const turn = context?.turn;

    if (!turn?.isConnected) return null;

    turnId = turn.getAttribute('data-turn-key') || '';

    if (!turnId) {
      if (!ctbJobSlotTurnIds.has(turn)) {
        ctbJobSlotTurnIds.set(turn,++ctbJobSlotTurnSequence);
      }
      turnId = 'dom:' + ctbJobSlotTurnIds.get(turn);
    }

    latestUserKey =
      ctbGetGptUserTurnSnapshot()?.last?.key || '';

    if (kind === 'chain') {
      text=ctbChainFindNewRunBox(
        verifiedAnchorKey
      )?.text ?? '';
    } else if (kind === 'initial') {
      if (ctbChainWatcher.active) return null;
      text = ctbChainFindNewRunBox(userKey)?.text || '';
    } else {
      text = getResponse() || '';
    }
  } else {
    if (kind !== 'manual') return null;
    text = getResponse() || '';
  }

  if (typeof text !== 'string' || !text.trim()) return null;
  if (kind !== 'manual' && !ctbChainIsRunInstruction(text)) {
    return null;
  }

  return {
    documentId:ctbJobSlotDocumentId,
    turnId,
    latestUserKey,
    mode:kind === 'manual' ? copyMode : 'strict',
    text,
    sourceUrl:location.href
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action==='ctbFinalChainVerification') {
    if (direct44.blocked()) {sendResponse({ok:false});return true;}
    ctbFinalChainVerification(msg)
      .then(sendResponse)
      .catch(()=>sendResponse({ok:false}));
    return true;
  }
  if (msg.action === 'ctbJobSlotSnapshot') {
    sendResponse({
      snapshot:ctbBuildJobSlotSnapshot(
        msg.kind,
        msg.userKey || ''
      )
    });
    return true;
  }

  if (msg.action === 'ctbJobSlotNotice') {
    if (msg.documentId !== ctbJobSlotDocumentId) {
      sendResponse({ok:false});
      return true;
    }

    const panel = document.getElementById('ctb-ai-panel');
    let el = panel?.querySelector('#ctb-job-slot-notice');

    if (msg.waiting === true) {
      if (!el && panel) {
        el = document.createElement('div');
        el.id = 'ctb-job-slot-notice';
        el.style.cssText =
          'font-size:10px;color:#a5b4fc;' +
          'margin-top:4px;line-height:1.35;';
        panel.querySelector('#ctb-body')?.appendChild(el);
      }

      if (el) {
        el.dataset.requestId = msg.requestId;
        el.textContent = '⏳ 이전 RUN의 Job 등록 완료 대기';
      }
    } else if (el?.dataset.requestId === msg.requestId) {
      el.remove();
    }

    sendResponse({ok:true});
    return true;
  }
  if (msg.action === 'ctbGetErrorReport') {
    if (SITE === 'chatgpt') {
      try {
        ctbDiagScan = {};
        ctbReadLatestButtonRun();
      } catch {
        ctbDiagEvent('watcher','scan_exception');
      }
    }

    sendResponse({
      build:CTB_RUNTIME_BUILD,
      site:SITE,
      hidden:document.hidden,
      streaming:SITE === 'chatgpt'
        ? chatgpt_isStreaming()
        : false,
      autoSend:
        document.getElementById(
          'ctb-ai-autosend'
        )?.checked ?? null,
      autoReturn:
        document.getElementById(
          'ctb-ai-auto-return'
        )?.checked ?? null,
      chain:SITE === 'chatgpt' ? {
        active:ctbChainWatcher.active,
        sending:ctbChainWatcher.sending,
        sameConversation:
          ctbChainWatcher.conversationUrl ===
          normalizeAutoReturnConversationUrl(
            location.href
          ),
        recovery:!!ctbChainWatcher.recoveryUserKey,
        baselineConnected:
          !!ctbChainWatcher.baselineAssistant?.isConnected,
        candidate:!!ctbChainWatcher.candidateText,
        attempted:!!ctbChainWatcher.lastAttemptText,
        startedAt:ctbChainWatcher.startedAt
      } : null,
      direct49:SITE==='chatgpt'?direct44.mode49():null,
      scan:ctbDiagScan,
      confirmation:ctbDiagConfirmation,
      lastConfirmationFailure:(()=>{
        try {
          return JSON.parse(sessionStorage.getItem(
            'ctb_last_confirmation_failure_v1'
          ) || 'null');
        } catch { return null; }
      })(),
      probes:SITE === 'telegram'
        ? Array.from(ctbReportProbes.values())
          .slice(-30).map(probe => ({
            active:probe.active,
            status:probe.status,
            stage:/^\d+(?:-\d+){1,2}$/.test(probe.runStage || '')
              ? probe.runStage : '',
            hasJob:!!probe.jobId,
            jobId:ctbTraceJob(probe.jobId),
            confirmed:!!probe.jobConfirmed,
            begin:!!probe.beginSeen,
            ready:!!probe.readySeen,
            bounded:!!probe.boundedOnly,
            candidates:probe.candidates.length
          }))
        : [],
      events:ctbDiagRead(),
      trace:ctbTraceRead()
    });

    return true;
  }

  if (msg.action === 'ctbAiTabListChanged') {
    ctbRefreshLiveAiTabs();
    sendResponse({ok: true});
    return true;
  }

  if (msg.action === 'ctbRestoreGptChain') {
    ctbRestoreGptChain(msg.route)
      .then(result=>{
        ctbDiagEvent('restore',
          result.ok?'ok':result.error);
        sendResponse(result);
      })
      .catch(()=>{
        ctbDiagEvent('restore','anchor_exception');
        sendResponse({
          ok:false,error:'anchor_exception'
        });
      });
    return true;
  }

  if (msg.action === 'getResponse') {
    if (SITE === 'telegram') {
      sendResponse({
        text: null,
        error:
          'telegram_cannot_be_ai_source',
        sourceSite: 'telegram',
        sourceUrl: location.href
      });

      return true;
    }

    if (msg.strictRun === true) {
      if (SITE !== 'chatgpt') {
        sendResponse({
          text: null,
          strictRunValid: false,
          error: 'strict_run_requires_chatgpt',
          sourceSite: SITE,
          sourceUrl: location.href
        });
        return true;
      }

      if (chatgpt_isStreaming()) {
        sendResponse({
          text: null,
          strictRunValid: false,
          error: 'chatgpt_still_streaming',
          sourceSite: SITE,
          sourceUrl: location.href
        });
        return true;
      }

      const next =
        typeof msg.initialUserKey === 'string' &&
        msg.initialUserKey
          ? (
              ctbChainWatcher.active
                ? null
                : ctbChainFindNewRunBox(
                    msg.initialUserKey
                  )
            )
          : ctbChainFindNewRunBox();
      const instruction = next?.text || null;

      sendResponse({
        text: instruction,
        strictRunValid: !!instruction,
        strictDomFallbackText:
          instruction
            ? ctbGetStrictDomCopyText(next)
            : '',
        useNativeCodeCopy: !!instruction,
        error: instruction ? '' : 'strict_run_invalid',
        sourceSite: SITE,
        sourceUrl: location.href
      });

      return true;
    }

    /*
     * ChatGPT 코드 모드는 background가
     * 실제 코드박스 Copy 버튼을 눌러 원문을 확보한다.
     */
    if (
      SITE === 'chatgpt' &&
      copyMode === 'code'
    ) {
      sendResponse({
        text: null,
        useNativeCodeCopy: true,
        sourceSite: SITE,
        sourceUrl: location.href
      });

      return true;
    }

    sendResponse({
      text: getResponse(),
      useNativeCodeCopy: false,
      sourceSite: SITE,
      sourceUrl: location.href
    });

    return true;
  }
  if (msg.action === 'checkStreaming') {
    sendResponse({ streaming: isStreaming() });
    return true;
  }
  if (
    msg.action ===
    'ctbRestorePanelsInThisTab'
  ) {
    const aiPanel =
      document.getElementById(
        'ctb-ai-panel'
      );

    const tgPanel =
      document.getElementById(
        'ctb-tg-panel'
      );

    if (!aiPanel || !tgPanel) {
      sendResponse({
        ok: false,
        error:
          '현재 탭에서 플로팅 패널을 찾지 못했습니다.'
      });
      return true;
    }

    chrome.storage.local.get(
      ['widget_state'],
      function(res) {
        const storageError =
          chrome.runtime.lastError;

        if (storageError) {
          sendResponse({
            ok: false,
            error:
              '패널 표시 설정 조회 실패'
          });
          return;
        }

        try {
          setPanelUiState(
            aiPanel,
            'widgetUiState_ai',
            'normal',
            true
          );

          setPanelUiState(
            tgPanel,
            'widgetUiState_tg',
            'normal',
            true
          );

          const widgetState =
            res?.widget_state === 'swapped'
              ? 'swapped'
              : 'normal';

          // 위치를 복사하지 않고 표시 상태만 복구한다.
          applyState(
            widgetState,
            false
          );

          const visiblePanel =
            aiPanel.dataset.ctbRouteVisible ===
              'true'
              ? aiPanel
              : tgPanel;

          requestAnimationFrame(
            function() {
              applyPreferredPanelPosition(
                visiblePanel
              );

              const visible =
                getComputedStyle(
                  visiblePanel
                ).display !== 'none';

              sendResponse({
                ok: visible,
                error: visible
                  ? ''
                  : '패널 표시 복구 실패'
              });
            }
          );
        } catch (error) {
          sendResponse({
            ok: false,
            error:
              error?.message ||
              '패널 복구 처리 실패'
          });
        }
      }
    );

    return true;
  }
  if (msg.action === 'ctbRestorePendingTelegramJob') {
    (async () => {
      if (ctbRestorePendingTelegramJob(msg.token)) {
        return true;
      }

      if (await ctbRestorePendingSendAnchor(msg.token)) {
        return ctbRestorePendingTelegramJob(msg.token);
      }

      return false;
    })().then(ok => sendResponse({ok}))
      .catch(() => sendResponse({ok:false}));

    return true;
  }
  if (msg.action === 'ctbTelegramRefreshProbe') {
    sendResponse({
      ok:SITE === 'telegram' &&
        !!telegram_findMessageRoot(),
      chatKey:telegram_getCurrentChatKey(),
      documentId:ctbTelegramRefreshDocumentId
    });
    return true;
  }

  if (msg.action === 'ctbCommitTelegramRefresh') {
    const reject = reason => {
      sendResponse({ok:false,reason});
      return true;
    };

    if (
      SITE !== 'telegram' ||
      msg.config?.enabled !== true ||
      !msg.config.epoch ||
      !location.hash ||
      msg.chatKey !== telegram_getCurrentChatKey() ||
      !Array.isArray(msg.routes) ||
      !msg.routes.length
    ) return reject('context_mismatch');

    if (telegram_sendWholeTextOnce.__busy) {
      return reject('send_busy');
    }

    const pendingJob = msg.routes.length === 1 &&
      msg.routes[0].status === 'awaiting_job';

    const pendingCheckpoint = pendingJob
      ? ctbReadPendingSendCheckpoint(msg.routes[0].token)
      : null;

    if (
      pendingJob &&
      !ctbPendingRefreshEligible(msg.routes[0],pendingCheckpoint)
    ) return reject('pending_refresh_not_eligible');

    const key = 'ctb_telegram_refresh_checkpoint_v1';
    let checkpoint;

    try {
      const previous = JSON.parse(
        sessionStorage.getItem(key) || 'null'
      );
      checkpoint = ctbGetRefreshCheckpoint(
        msg.config,previous,Date.now()
      );

      if (
        !previous ||
        previous.epoch !== checkpoint.epoch ||
        previous.nextAt !== checkpoint.nextAt
      ) {
        sessionStorage.setItem(
          key,JSON.stringify(checkpoint)
        );
      }
    } catch {
      return reject('checkpoint_read_failed');
    }

    if (!pendingJob && Date.now() < checkpoint.nextAt) {
      return reject('not_due');
    }

    const inputs = Array.from(
      document.querySelectorAll(
        'div.input-message-input[contenteditable="true"]'
      )
    ).filter(input => input.isConnected);

    if (
      !inputs.length ||
      inputs.some(input =>
        !telegram_composerIsEmpty(input)
      ) ||
      document.querySelector(
        '.popup-new-media,.popup-send-photo'
      ) ||
      telegram_getVisibleFilePopup()
    ) return reject('composer_or_attachment');

    const allowed = new Map(
      msg.routes.map(route => [
        route.token,route
      ])
    );

    for (const probe of ctbReportProbes.values()) {
      if (!probe.active) continue;
      const route = allowed.get(probe.routeToken);

      if (
        pendingJob && route &&
        probe.chatKey === msg.chatKey &&
        !probe.jobId &&
        !probe.jobConfirmed &&
        !probe.beginSeen &&
        !probe.readySeen &&
        !probe.candidates.length &&
        !probe.foreignJobSeen &&
        probe.pendingSend &&
        ctbReadRunStage(probe.pendingSend.text) === route.runStage
      ) continue;

      if (
        !route ||
        !probe.jobConfirmed ||
        probe.jobId !== route.jobId ||
        probe.chatKey !== msg.chatKey ||
        probe.beginSeen ||
        probe.readySeen ||
        probe.candidates.length ||
        probe.pendingSend
      ) return reject('active_probe_unsafe');
    }

    if (
      ctbReportDispatchState.ownerJobId ||
      ctbReportDispatchState.blockedJobId
    ) return reject('report_dispatch_busy');

    const entries = ctbReadTelegramRecoveryEntries();
    for (const route of msg.routes) {
      if (pendingJob) continue;
      if (
        route.status !== 'awaiting_result' ||
        route.jobRecoveryAnchor?.chatKey !== msg.chatKey
      ) return reject('route_anchor_invalid');

      const range = ctbReadTelegramRecoveryRange(
        entries,route
      );
      if (
        !range.ok ||
        range.ready ||
        range.sequence
      ) return reject('report_present_or_incomplete');
    }

    try {
      sessionStorage.setItem(
        key,
        JSON.stringify(
          ctbGetRefreshCheckpoint(
            msg.config,null,Date.now()
          )
        )
      );
    } catch {
      return reject('checkpoint_write_failed');
    }

    if (pendingJob) {
      try {
        sessionStorage.setItem(
          CTB_PENDING_SEND_KEY,
          JSON.stringify({
            ...pendingCheckpoint,reloadedAt:Date.now()
          })
        );
      } catch {
        return reject('pending_checkpoint_write_failed');
      }
    }

    ctbTrace('telegram_refresh',{
      routeCount:msg.routes.length,
      pendingJob,
      hidden:document.hidden,
      health:ctbTelegramHealth()
    });

    sendResponse({
      ok:true,
      documentId:ctbTelegramRefreshDocumentId
    });
    location.reload();
    return true;
  }

  if (msg.action === 'ctbAutoReturnWatch') {
    const probe = ctbReportProbes.get(msg.token);

    const respond = result => {
      const health = SITE === 'telegram'
        ? ctbTelegramHealth() : null;

      const liveProbe = ctbReportProbes.get(msg.token);
      const completed = result.restored ||
        liveProbe?.status === 'ready_detected';

      if (result.ok && !completed) {
        if (
          !health?.rootConnected ||
          !health.bubbleCount ||
          !health.observerConnected
        ) {
          result = {
            ...result,ok:false,
            error:'telegram_dom_unavailable'
          };
        } else if (!liveProbe?.active) {
          result = {
            ...result,ok:false,
            error:'telegram_probe_not_armed'
          };
        }
      }

      sendResponse({
        ...result,
        health,
        documentHidden:document.hidden === true,
        visibilityState:document.visibilityState || ''
      });
    };

    if (SITE !== 'telegram') {
      respond({ok:false,error:'telegram_probe_not_armed'});
      return true;
    }

    if (
      msg.chatKey &&
      msg.chatKey !== telegram_getCurrentChatKey()
    ) {
      respond({ok:false,error:'telegram_chat_mismatch'});
      return true;
    }

    if (probe?.active && probe.routeToken === msg.token) {
      telegram_ensureAnswerBatchObserver();
      telegram_captureAnswerBatch();

      if (probe.active && !probe.jobId) {
        const proof = ctbPendingSendProof(probe);

        if (proof) {
          const entry = ctbReadTelegramRecoveryEntries()
            .find(item =>
              !item.outgoing &&
              item.key === proof.recoveryAnchor.key &&
              item.order === proof.recoveryAnchor.order
            );

          if (entry) {
            ctbReportProbeObserve(entry,probe);
          }
        }
      }
    }

    if (
      msg.recoveryRoute?.token === msg.token &&
      probe?.status !== 'ready_detected'
    ) {
      const result =
        ctbRestoreTelegramReport(msg.recoveryRoute);

      if (result.restored || !probe?.active || !result.ok) {
        if (result.restored) {
          ctbDiagEvent('recovery','report_restored');
        }
        respond(result);
        return true;
      }
    }

    if (
      !probe ||
      probe.routeToken !== msg.token ||
      (!probe.active && probe.status !== 'ready_detected')
    ) {
      respond({ok:false,error:'telegram_probe_not_armed'});
      return true;
    }

    respond({
      ok:true,
      status:probe.status,
      jobId:probe.jobId,
      candidateCount:probe.candidates.length
    });
    return true;
  }
  if (msg.action === 'ctbAutoReturnDeliver') {
    (async function() {
      if (
        SITE !== 'chatgpt' ||
        !msg.conversationUrl ||
        normalizeAutoReturnConversationUrl(location.href) !==
          msg.conversationUrl
      ) {
        return {
          ok: false,
          phase: 'gpt_target_failed',
          error: '원본 ChatGPT 대화가 일치하지 않음'
        };
      }

      const baseline = ctbGetGptUserTurnSnapshot();

      if (msg.retryAnchor && (
        !baseline?.last?.key ||
        !ctbGptSameUserTurn(
          baseline.last,
          {key:msg.retryAnchor.key}
        ) ||
        baseline.entries.length !== msg.retryAnchor.count
      )) {
        return {
          ok:false,
          sent:false,
          sendAttempted:false,
          phase:'gpt_target_failed',
          error:'GPT 사용자 메시지 변경'
        };
      }

      const readiness = await ctbWaitForAutoReturnInput(
        msg.conversationUrl,
        baseline
      );

      if (readiness.state !== 'ready') {
        const errors = {
          target:'GPT 원본 대화 또는 사용자 메시지 변경',
          busy:'ChatGPT 기존 전송 진행 중',
          missing:'ChatGPT 입력창 없음',
          streaming:'ChatGPT가 현재 답변 중이어서 자동전송 차단',
          attachment:'기존 ChatGPT 첨부파일 또는 업로드 작업이 있어 자동전송 차단'
        };

        return {
          ok:false,
          sent:false,
          sendAttempted:false,
          readinessState:readiness.state,
          pasted:false,
          retryAnchor:
            readiness.state === 'missing' &&
            baseline?.last?.key
              ? {
                  key:baseline.last.key,
                  count:baseline.entries.length
                }
              : null,
          phase:readiness.state === 'target'
            ? 'gpt_target_failed'
            : 'gpt_input_failed',
          error:errors[readiness.state] || '입력창 준비 실패'
        };
      }

      const baselineContext =
        chatgpt_getLatestAssistantContext();
      const baselineAssistant =
        baselineContext?.message ||
        baselineContext?.assistant ||
        null;
      const baselineText = ctbChainNormalizeText(
        baselineContext?.assistant?.textContent || ''
      );
      const baselineUserCount =
        ctbChainCountUserMessages();

      const result = await chatgpt_pasteInput(
        msg.text,
        true,
        msg.conversationUrl,
        { autoReturn: true }
      );

      if (
        result?.ok === true &&
        result?.sent === true &&
        msg.chainEnabled === true &&
        msg.chainRouteId &&
        msg.chainToken
      ) {
        try {
          await ctbRestoreGptChain({
            routeId:msg.chainRouteId,
token:msg.chainToken,
            conversationUrl:msg.conversationUrl,
            sourceConversationUrl:msg.conversationUrl,
            status:'awaiting_gpt',
            phase:'waiting_gpt_response',
            chainEnabled:true,
            recoveryUserKey:result.recoveryUserKey,
            gptProof:result.gptProof ?? null
          });
        } catch {
          ctbDiagEvent('restore','anchor_exception');
        }
      }

      return {
        ok: result?.ok === true && result?.sent === true,
        sent: result?.sent === true,
        sendAttempted: result?.sendAttempted === true,
        uncertain: result?.uncertain === true,
        gptProof:result?.gptProof || null,
        recoveryUserKey:
          typeof result?.recoveryUserKey === 'string'
            ? result.recoveryUserKey
            : '',
        phase:
          result?.ok === true && result?.sent === true
            ? 'gpt_send_success'
            : (result?.phase || 'gpt_send_failed'),
        error: result?.error || '',
        documentHidden: document.hidden === true,
        visibilityState: document.visibilityState || ''
      };
    })()
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          sent: false,
          phase: 'gpt_send_failed',
          error: error?.message || String(error)
        });
      });

    return true;
  }
  if (msg.action === 'pasteToAI') {
    pasteToAI(msg.text, msg.autoSend).then(sendResponse);
    return true;
  }
  if (msg.action === 'getTelegramMessage') {
    sendResponse({ text: telegram_getMessageForMode(msg.tgCopyMode || 'all') });
    return true;
  }
  if (msg.action === 'getTelegramRouteContext') {
    const result = telegram_getRouteContext();
    const legacyStageHints = {};
    const legacyJobHints = {};

    for (const token of (
      Array.isArray(msg.legacyStageTokens)
        ? msg.legacyStageTokens.slice(-50)
        : []
    )) {
      if (
        typeof token !== 'string' ||
        !/^[a-zA-Z0-9-]{1,128}$/.test(token)
      ) continue;

      const stage = ctbReadLegacyPendingStage(token);
      if (stage) legacyStageHints[token] = stage;

      const hint = ctbReadCancelledJobHint(token);
      if (hint) legacyJobHints[token] = hint;
    }

    sendResponse({
      ...result,
      legacyStageHints,
      legacyJobHints
    });

    return true;
  }
  if (msg.action === 'sendToTelegram') {
    if (
      SITE === 'telegram' &&
      Array.isArray(msg.supersedes)
    ) {
      ctbSyncRegisteredCancelledRoutes(
        msg.supersedes.map(token => ({
          routingVersion:'061-8',
          autoReturn:true,
          token,
          status:'cancelled',
          phase:'latest_run_replaced'
        }))
      );
    }

    const hasActiveReportProbe =
      Array.from(ctbReportProbes.values()).some(
        function(probe) {
          return probe.active;
        }
      );

    if (
      SITE === 'telegram' &&
      msg.autoSend === true &&
      !msg.ctbReturnToken &&
      hasActiveReportProbe
    ) {
      sendResponse({
        ok: false,
        error: '이전 자동회신 Job이 진행 중입니다.'
      });

      return true;
    }

    const probeRequested =
      SITE === 'telegram' &&
      msg.autoSend === true &&
      !!msg.ctbReturnToken;

    if (probeRequested) {
      const registeredProbe = ctbRegisterReportProbe(
        msg.ctbReturnToken,
        msg.runStage || '',
        msg.boundedOnly === true
      );

      if (!registeredProbe) {
        sendResponse({
          ok: false,
          error: '이전 자동회신 Job이 진행 중입니다.'
        });
        return true;
      }
    }

    const pendingJobBaseline = probeRequested
      ? telegram_captureOutgoingBaseline()
      : null;

    telegram_sendWholeTextOnce(
      msg.text,
      msg.autoSend,
      async baseline => {
        const probe = ctbReportProbes.get(msg.ctbReturnToken);

        if (probeRequested && probe?.active) {
          probe.pendingSend = {
            text:msg.text,
            baseline
          };

          const saved = await ctbSavePendingSendCheckpoint(
            probe,msg.text,baseline
          );

          ctbTrace('telegram_send_checkpoint',{
            stage:ctbTraceStage(probe.runStage),
            saved,
            baselineOrder:baseline.lastOrder,
            health:ctbTelegramHealth()
          });
        }
      }
    ).then(function(result) {
      const probe = ctbReportProbes.get(msg.ctbReturnToken);

      if (
        probeRequested &&
        !result?.ok &&
        result?.sendAttempted === true &&
        result?.uncertain === true &&
        (probe?.pendingSend || probe?.jobConfirmed) &&
        (probe.active || probe.status === 'ready_detected')
      ) {
        sendResponse({
          ...result,
          jobWatchRetained:true,
          sendProof:ctbPendingSendProof(probe),
          error:'Telegram 발신 미확인 · Job 감시 유지'
        });
        return;
      }

      if (probe && (!result?.ok || probe.jobConfirmed)) {
        probe.pendingSend = null;
      }

      if (probeRequested) {
        ctbClearPendingSendCheckpoint(msg.ctbReturnToken);
      }

      if (!result?.ok && probeRequested) {
        ctbReportProbeCancel(
          ctbReportProbes.get(msg.ctbReturnToken) ||
            ctbReportProbe
        );
        ctbReportProbes.delete(msg.ctbReturnToken);
        ctbRenderReportJobList();
      }

      if (
        probeRequested &&
        result?.ok === true &&
        result?.sent === true
      ) {
        ctbPersistPendingJobAnchor(
          ctbReportProbes.get(msg.ctbReturnToken),
          msg.text,
          pendingJobBaseline
        );
      }

      sendResponse(result);
    }).catch(function(error) {
      if (probeRequested) {
        ctbReportProbeCancel(
          ctbReportProbes.get(msg.ctbReturnToken) ||
            ctbReportProbe
        );
        ctbReportProbes.delete(msg.ctbReturnToken);
        ctbRenderReportJobList();
      }

      sendResponse({
        ok: false,
        error: error?.message || String(error)
      });
    });

    return true;
  }
});

// ── 위젯 스위치 탭 간 동기화 ──
chrome.storage.onChanged.addListener((changes) => {
  if (changes?.bridge_mode) {
    copyMode = changes.bridge_mode.newValue;
    document.querySelectorAll('#ctb-ai-mode-full, #ctb-ai-mode-code').forEach(b => {
      b.classList.toggle('ctb-mode-active',
        (b.id === 'ctb-ai-mode-full' && copyMode === 'full') ||
        (b.id === 'ctb-ai-mode-code' && copyMode === 'code'));
    });
  }
  if (changes?.bridge_tgmode) {
    tgCopyMode = changes.bridge_tgmode.newValue;
    document.querySelectorAll('#ctb-tgmode-all, #ctb-tgmode-last').forEach(b => {
      b.classList.toggle('ctb-mode-active',
        (b.id === 'ctb-tgmode-all' && tgCopyMode === 'all') ||
        (b.id === 'ctb-tgmode-last' && tgCopyMode === 'last'));
    });
  }
  if (changes?.widget_state) {
    applyState(changes.widget_state.newValue || 'normal', true);
  }
  if (changes?.widgetUiState_ai) {
    const aiPanel =
      document.getElementById(
        'ctb-ai-panel'
      );

    if (aiPanel && SITE !== 'chatgpt') {
      setPanelUiState(
        aiPanel,
        'widgetUiState_ai',
        changes.widgetUiState_ai
          .newValue ||
          'normal',
        false
      );
    }
  }

  if (changes?.widgetUiState_tg) {
    const tgPanel =
      document.getElementById(
        'ctb-tg-panel'
      );

    if (tgPanel && SITE !== 'chatgpt') {
      setPanelUiState(
        tgPanel,
        'widgetUiState_tg',
        changes.widgetUiState_tg
          .newValue ||
          'normal',
        false
      );
    }
  }
  console.log('[ONCHANGED] full keys=', JSON.stringify(Object.keys(changes||{})));
});

// ── 위젯 상태 적용 ──
function applyState(state, keepPosition) {
  var ai = document.getElementById('ctb-ai-panel');
  var tg = document.getElementById('ctb-tg-panel');
  if (!ai || !tg) return;

  var isTG = location.hostname.indexOf('web.telegram.org') >= 0;
  var showAI = (state === 'swapped') ? isTG : !isTG;

  var currentPanel = null;
  if (getComputedStyle(ai).display !== 'none') {
    currentPanel = ai;
  } else if (getComputedStyle(tg).display !== 'none') {
    currentPanel = tg;
  }

  var nextPanel = showAI ? ai : tg;
  var nextStorageKey = showAI ? 'widgetPos_ai' : 'widgetPos_tg';

  console.log('[APPLYSTATE] state=', state, ' isTG=', isTG, ' showAI=', showAI, 'keepPosition=', !!keepPosition);

  if (keepPosition && currentPanel && currentPanel !== nextPanel) {
    copyPanelPosition(currentPanel, nextPanel, nextStorageKey);
  }

  ai.dataset.ctbRouteVisible =
    showAI
      ? 'true'
      : 'false';

  tg.dataset.ctbRouteVisible =
    showAI
      ? 'false'
      : 'true';

  syncPanelDisplay(ai);
  syncPanelDisplay(tg);

  syncBridgeTargetPickerVisibility();
}

// ── 위젯 스위치 ──
function toggleOtherWidget() {
  console.log('[TOGGLE] called');
  const aiPanel = document.getElementById('ctb-ai-panel');
  const tgPanel = document.getElementById('ctb-tg-panel');
  if (!aiPanel || !tgPanel) return;
  chrome.storage.local.get(['widget_state'], function(res) {
    var current = res && res.widget_state === 'swapped' ? 'swapped' : 'normal';
    var next = current === 'normal' ? 'swapped' : 'normal';
    applyState(next, true);
    chrome.storage.local.set({ widget_state: next });
  });
}

// ── 사이트별 위젯 주입 ──
if (SITE === 'telegram' || SITE) {
  const onReady = () => {
    console.log("[Bridge] SITE=", SITE, "readyState=", document.readyState, "body=", !!document.body);

if(SITE==='chatgpt')try{
 const r=ctbDiagRead().reverse().find(x=>x.kind==='refresh')?.at
 const d=performance.timeOrigin-r
 const nav=performance.getEntriesByType('navigation')[0]
 if(d>=0&&d<10000&&nav?.type==='reload'&&new URL(nav.name).pathname===location.pathname)
 sessionStorage['tg12r'+telegram_cacheHashText(location.pathname)]=performance.timeOrigin
}catch{}
    injectAIWidget();
    injectTGWidget();
    injectTokenCounter();

    window.addEventListener('pageshow', function() {
      ctbRefreshLiveAiTabs();
    });

    document.addEventListener(
      'visibilitychange',
      function() {
        if (document.visibilityState === 'visible') {
          ctbRefreshLiveAiTabs();
          syncBridgeTargetPickerVisibility();
        }
      }
    );

    chrome.storage.local.get(
      [
        'widget_state',
        ctbPanelPersistentKey('widgetUiState_ai'),
        ctbPanelPersistentKey('widgetUiState_tg'),
        ctbPanelPersistentKey('widgetPos_ai'),
        ctbPanelPersistentKey('widgetPos_tg')
      ],
      function(res) {
        const aiPanel =
          document.getElementById(
            'ctb-ai-panel'
          );

        const tgPanel =
          document.getElementById(
            'ctb-tg-panel'
          );

        if (aiPanel) {
          setPanelUiState(
            aiPanel,
            'widgetUiState_ai',
            readPanelUiState(
              'widgetUiState_ai',
              res?.[ctbPanelPersistentKey('widgetUiState_ai')]
            ),
            false
          );

          const aiPosition =
            ctbReadPanelPosition(
              'widgetPos_ai',
              res?.[ctbPanelPersistentKey('widgetPos_ai')]
            );

          if (
            aiPosition &&
            !ctbPanelPositionRevision.widgetPos_ai
          ) {
            applyStoredPanelPosition(
              aiPanel,
              'widgetPos_ai',
              aiPosition
            );
          }
        }

        if (tgPanel) {
          setPanelUiState(
            tgPanel,
            'widgetUiState_tg',
            readPanelUiState(
              'widgetUiState_tg',
              res?.[ctbPanelPersistentKey('widgetUiState_tg')]
            ),
            false
          );

          const tgPosition =
            ctbReadPanelPosition(
              'widgetPos_tg',
              res?.[ctbPanelPersistentKey('widgetPos_tg')]
            );

          if (
            tgPosition &&
            !ctbPanelPositionRevision.widgetPos_tg
          ) {
            applyStoredPanelPosition(
              tgPanel,
              'widgetPos_tg',
              tgPosition
            );
          }
        }

        console.log(
          '[INIT] widget_state=',
          res?.widget_state,
          'SITE=',
          SITE
        );

        applyState(
          res?.widget_state ||
          'normal'
        );

        if (SITE === 'chatgpt') {
          ctbRestoreScopedPanelPositions()
            .catch(function(error) {
              console.warn(
                '[CTB] 탭별 패널 위치 복원 실패',
                error?.message || ''
              );
            });
        }
      }
    );
  };

  if (document.readyState !== 'loading') { onReady(); }
  else { document.addEventListener('DOMContentLoaded', onReady); }
}

})();
