const DEEPSEEK_API_KEY_KEY = 'bridge_deepseek_api_key';
const DEEPSEEK_BALANCE_STATE_KEY = 'bridge_deepseek_balance_state';
const DEEPSEEK_USAGE_HISTORY_KEY = 'bridge_deepseek_usage_history';

function $(id) {
  return document.getElementById(id);
}

function maskApiKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '저장됨';
  return key.slice(0, 4) + '...' + key.slice(-4);
}

function formatCurrency(amount, currency) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '-';
  if (currency === 'USD') return '$' + n.toFixed(2);
  if (currency === 'CNY') return '¥' + n.toFixed(2);
  return currency + ' ' + n.toFixed(2);
}

function formatDateTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return yy + '.' + mm + '.' + dd + ' ' + hh + ':' + mi;
}

function renderState(res) {
  const key = res[DEEPSEEK_API_KEY_KEY] || '';
  const state = res[DEEPSEEK_BALANCE_STATE_KEY] || null;
  const history = Array.isArray(res[DEEPSEEK_USAGE_HISTORY_KEY]) ? res[DEEPSEEK_USAGE_HISTORY_KEY] : [];

  const keyStatus = $('deepseek-key-status');
  const balanceStatus = $('deepseek-balance-status');

  if (key) {
    keyStatus.textContent = '저장됨: ' + maskApiKey(key);
  } else {
    keyStatus.textContent = 'API 키 없음';
  }

  if (!state || !state.configured) {
    balanceStatus.textContent = '잔액 미조회';
    return;
  }

  if (state.status === 'error') {
    balanceStatus.textContent = '잔액 조회 실패: ' + (state.error || '알 수 없음');
    return;
  }

  if (state.status === 'ok') {
    const current = formatCurrency(state.amount, state.currency);
    const latestUsage = history.length ? formatCurrency(history[0].amount, history[0].currency) : '$0.00';
    const updated = state.updatedAt ? formatDateTime(state.updatedAt) : '';
    balanceStatus.textContent = '현재 ' + current + ' / 최근 사용 ' + latestUsage + (updated ? ' / ' + updated : '');
    return;
  }

  balanceStatus.textContent = '잔액 대기 중';
}

function refreshPopupState() {
  chrome.storage.local.get([
    DEEPSEEK_API_KEY_KEY,
    DEEPSEEK_BALANCE_STATE_KEY,
    DEEPSEEK_USAGE_HISTORY_KEY
  ], renderState);
}

function requestBalanceRefresh() {
  const balanceStatus = $('deepseek-balance-status');
  balanceStatus.textContent = '잔액 조회 중...';

  chrome.runtime.sendMessage({ action: 'refreshDeepSeekBalance' }, function(res) {
    const runtimeError = chrome.runtime.lastError;
    if (runtimeError) {
      balanceStatus.textContent = '조회 실패: ' + runtimeError.message;
      return;
    }

    if (!res || !res.ok) {
      balanceStatus.textContent = '조회 실패: ' + (res && res.error ? res.error : '알 수 없음');
      refreshPopupState();
      return;
    }

    refreshPopupState();
  });
}

document.addEventListener('DOMContentLoaded', function() {
  const input = $('deepseek-api-key');
  const saveBtn = $('save-deepseek-key');
  const clearBtn = $('clear-deepseek-key');
  const refreshBtn = $('refresh-deepseek-balance');
  const showFloatingPanelsBtn =
    $('bridge-show-floating-panels');

  const showFloatingPanelsStatus =
    $('bridge-show-floating-panels-status');

  refreshPopupState();

  saveBtn.addEventListener('click', function() {
    const key = input.value.trim();

    if (!key) {
      $('deepseek-key-status').textContent = '저장할 API 키를 입력하세요.';
      return;
    }

    chrome.storage.local.set({ [DEEPSEEK_API_KEY_KEY]: key }, function() {
      input.value = '';
      $('deepseek-key-status').textContent = '저장됨: ' + maskApiKey(key);
      requestBalanceRefresh();
    });
  });

  clearBtn.addEventListener('click', function() {
    chrome.storage.local.remove([
      DEEPSEEK_API_KEY_KEY,
      DEEPSEEK_BALANCE_STATE_KEY,
      DEEPSEEK_USAGE_HISTORY_KEY
    ], function() {
      input.value = '';
      $('deepseek-key-status').textContent = 'API 키 삭제됨';
      $('deepseek-balance-status').textContent = '잔액 미조회';
    });
  });

  refreshBtn.addEventListener('click', requestBalanceRefresh);

  if (showFloatingPanelsBtn) {
    showFloatingPanelsBtn.addEventListener(
      'click',
      function() {
        const showResult = function(message) {
          if (showFloatingPanelsStatus) {
            showFloatingPanelsStatus.textContent =
              message;
          }
        };

        showFloatingPanelsBtn.disabled = true;

        const finish = function(message) {
          showFloatingPanelsBtn.disabled = false;
          showResult(message);
        };

        chrome.tabs.query(
          {
            active: true,
            currentWindow: true
          },
          function(tabs) {
            const queryError =
              chrome.runtime.lastError;

            const tab = tabs?.[0];

            if (
              queryError ||
              !tab ||
              !Number.isInteger(tab.id)
            ) {
              finish(
                '현재 탭을 확인하지 못했습니다.'
              );
              return;
            }

            let supported = false;

            try {
              const url = new URL(tab.url);

              supported =
                url.protocol === 'https:' &&
                [
                  'chatgpt.com',
                  'chat.openai.com',
                  'claude.ai',
                  'gemini.google.com',
                  'web.telegram.org'
                ].includes(url.hostname);
            } catch (error) {
              supported = false;
            }

            if (!supported) {
              finish(
                '복구할 ChatGPT 또는 Telegram 탭을 먼저 선택하세요.'
              );
              return;
            }

            chrome.tabs.sendMessage(
              tab.id,
              {
                action:
                  'ctbRestorePanelsInThisTab'
              },
              function(result) {
                const messageError =
                  chrome.runtime.lastError;

                if (
                  messageError ||
                  result?.ok !== true
                ) {
                  finish(
                    result?.error ||
                    '현재 탭의 패널 복구에 실패했습니다.'
                  );
                  return;
                }

                finish(
                  '현재 탭의 플로팅 패널 복구 완료'
                );
              }
            );
          }
        );
      }
    );
  }
});
// ────────────────────────────────────────
// AI 응답 완료 알림 설정
// ────────────────────────────────────────
const BRIDGE_NOTIFY_POPUP_ENABLED_KEY = 'bridge_notify_popup_enabled';
const BRIDGE_NOTIFY_ATTENTION_ENABLED_KEY = 'bridge_notify_attention_enabled';

function setBridgeCompleteNotifyStatus() {
 const status = document.getElementById('bridge-complete-notify-status');
 const popupToggle = document.getElementById('bridge-notify-popup-toggle');
 const attentionToggle = document.getElementById('bridge-notify-attention-toggle');

 if (!status || !popupToggle || !attentionToggle) return;

 const popupText = popupToggle.checked ? '팝업 ON' : '팝업 OFF';
 const attentionText = attentionToggle.checked ? '깜빡임 ON' : '깜빡임 OFF';

 status.textContent = popupText + ' / ' + attentionText + ' · AI 응답 완료에만 적용';
}

function initBridgeCompleteNotifyToggles() {
 const popupToggle = document.getElementById('bridge-notify-popup-toggle');
 const attentionToggle = document.getElementById('bridge-notify-attention-toggle');

 if (!popupToggle || !attentionToggle) return;
 if (popupToggle.dataset.bridgeNotifyReady === 'true') return;

 popupToggle.dataset.bridgeNotifyReady = 'true';
 attentionToggle.dataset.bridgeNotifyReady = 'true';

 chrome.storage.local.get({
 [BRIDGE_NOTIFY_POPUP_ENABLED_KEY]: true,
 [BRIDGE_NOTIFY_ATTENTION_ENABLED_KEY]: true
 }, (res) => {
 popupToggle.checked = res[BRIDGE_NOTIFY_POPUP_ENABLED_KEY] !== false;
 attentionToggle.checked = res[BRIDGE_NOTIFY_ATTENTION_ENABLED_KEY] !== false;
 setBridgeCompleteNotifyStatus();
 });

 popupToggle.addEventListener('change', () => {
 chrome.storage.local.set({
 [BRIDGE_NOTIFY_POPUP_ENABLED_KEY]: !!popupToggle.checked
 }, setBridgeCompleteNotifyStatus);
 });

 attentionToggle.addEventListener('change', () => {
 chrome.storage.local.set({
 [BRIDGE_NOTIFY_ATTENTION_ENABLED_KEY]: !!attentionToggle.checked
 }, setBridgeCompleteNotifyStatus);
 });
}

if (document.readyState === 'loading') {
 document.addEventListener('DOMContentLoaded', initBridgeCompleteNotifyToggles);
} else {
 initBridgeCompleteNotifyToggles();
}

const CTB_INITIAL_AUTO_KEY =
  'bridge_initial_auto_run_v1';

async function initCtbInitialAutoRun() {
  const toggle = $('bridge-initial-auto-run');
  const status = $('bridge-initial-auto-status');

  if (!toggle || !status) return;

  async function render() {
    const data = await chrome.storage.local.get([
      CTB_INITIAL_AUTO_KEY,
      'bridge_gpt_saved_settings',
      'bridge_autosend_ai'
    ]);

    const config =
      data[CTB_INITIAL_AUTO_KEY] || {};

    toggle.checked = config.enabled === true;
    status.style.color = '#8888cc';

    if (!toggle.checked) {
      status.textContent = 'OFF · 모든 GPT 탭';
      return;
    }

    status.textContent =
      'ON · 모든 GPT 탭 · 자동전송 및 자동회신 자동 체크';
  }

  try {
    await render();
    toggle.disabled = false;
  } catch {
    status.textContent = '설정 조회 실패';
    return;
  }

  toggle.addEventListener('change', async function() {
    const enabled = toggle.checked;

    toggle.disabled = true;

    try {
      await chrome.storage.local.set({
        [CTB_INITIAL_AUTO_KEY]: {
          enabled,
          epoch:crypto.randomUUID()
        }
      });

      await render();
    } catch (error) {
      try {
        await render();
      } catch {}

      status.style.color = '#ef4444';
      status.textContent =
        error?.message || '설정 저장 실패';
    } finally {
      toggle.disabled = false;
    }
  });
}

function ctbPopupIsGptConversation(value) {
  try {
    const url = new URL(value);

    return (
      url.protocol === 'https:' &&
      ['chatgpt.com', 'chat.openai.com']
        .includes(url.hostname) &&
      /(?:^|\/)c\/[a-zA-Z0-9-]+\/?$/
        .test(url.pathname)
    );
  } catch {
    return false;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    initCtbInitialAutoRun
  );
} else {
  initCtbInitialAutoRun();
}

const CTB_GPT_REFRESH_KEY =
  'bridge_gpt_auto_refresh_v1';

function ctbRefreshMinutes(value) {
  const n = Number(value);

  return Number.isInteger(n) && n >= 1 && n <= 120
    ? n : 3;
}

async function initCtbGptRefresh() {
  const toggle = $('bridge-gpt-refresh-toggle');
  const minutes = $('bridge-gpt-refresh-minutes');
  const status = $('bridge-gpt-refresh-status');

  if (!toggle || !minutes || !status) return;

  async function read() {
    const data = await chrome.storage.local.get(
      CTB_GPT_REFRESH_KEY
    );
    return data[CTB_GPT_REFRESH_KEY] || {};
  }

  async function render() {
    const config = await read();

    toggle.checked = config.enabled === true;
    minutes.value = String(
      ctbRefreshMinutes(config.minutes)
    );

    status.textContent = toggle.checked
      ? 'ON · 모든 GPT 탭 · ' +
        minutes.value + '분마다 확인'
      : 'OFF · 주기 저장됨';
  }

  async function save(changeToggle) {
    const enabled = toggle.checked;
    const value = Number(minutes.value);

    toggle.disabled = true;
    minutes.disabled = true;

    try {
      const old = await read();

      if (
        !Number.isInteger(value) ||
        value < 1 || value > 120
      ) {
        throw Error('1~120분 사이의 정수를 입력하세요.');
      }
      const next = {
        ...old,
        minutes: value,
        enabled: changeToggle
          ? enabled
          : old.enabled === true,
        epoch: crypto.randomUUID()
      };

      delete next.tabId;

      await chrome.storage.local.set({
        [CTB_GPT_REFRESH_KEY]: next
      });

      await render();

    } catch (error) {
      try { await render(); } catch {}

      status.textContent =
        error?.message || '설정 저장 실패';

    } finally {
      toggle.disabled = false;
      minutes.disabled = false;
    }
  }

  try {
    await render();
    toggle.disabled = false;
    minutes.disabled = false;
  } catch {
    status.textContent = '설정 조회 실패';
    return;
  }

  toggle.addEventListener('change', () => save(true));
  minutes.addEventListener('change', () => save(false));
}

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    initCtbGptRefresh
  );
} else {
  initCtbGptRefresh();
}


function ctbReportErrorCategory(error) {
  const text = String(error || '');

  if (!text) return '';

  const rules = [
    [/입력창 없음/,'composer_missing'],
    [/작성 중인 ChatGPT 입력 내용/,'composer_draft'],
    [/현재 답변 중/,'composer_streaming'],
    [/첨부파일 또는 업로드/,'composer_attachment'],
    [/기존 전송 진행 중/,'composer_busy'],
    [/중복|이미 전송/,'duplicate'],
    [/코드박스|복사|clipboard/i,'copy'],
    [/원문|실행 지침 형식/,'instruction'],
    [/Job|보고서|완료보고/,'job_report'],
    [/입력창|첨부|답변 중/,'composer'],
    [/대화|원본|탭/,'target'],
    [/불명확|미확인|확인 실패/,'unconfirmed'],
    [/Telegram/,'telegram']
  ];

  return rules.find(rule =>
    rule[0].test(text)
  )?.[1] || 'other';
}

function ctbInitErrorReport() {
  const button =
    document.getElementById('ctb-copy-error-report');
  const status =
    document.getElementById('ctb-error-report-status');
  const output =
    document.getElementById('ctb-error-report-text');

  if (!button || !status || !output) return;

  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = '진단 정보 수집 중';

    try {
      const data = await chrome.storage.local.get([
        'bridge_auto_return_routes',
        'bridge_initial_auto_run_v1',
        'bridge_gpt_auto_refresh_v1',
        'ctb_background_trace_v2'
      ]);

      const tabs = await chrome.tabs.query({
        url:[
          'https://chatgpt.com/*',
          'https://chat.openai.com/*',
          'https://web.telegram.org/*'
        ]
      });

      const snapshots = await Promise.all(
        tabs.map(async tab => {
          const meta = {
            tabId:tab.id,
            active:!!tab.active,
            discarded:!!tab.discarded,
            status:tab.status
          };

          if (tab.discarded) return meta;

          try {
            const report = await Promise.race([
              chrome.tabs.sendMessage(
                tab.id,
                {action:'ctbGetErrorReport'},
                {frameId:0}
              ),
              new Promise(resolve =>
                setTimeout(() => resolve(null),1500)
              )
            ]);

            return {
              ...meta,
              report:report || 'no_response'
            };
          } catch {
            return {
              ...meta,
              report:'unavailable'
            };
          }
        })
      );

      const routes = (
        Array.isArray(data.bridge_auto_return_routes)
          ? data.bridge_auto_return_routes
          : []
      ).slice().sort((a,b) =>
        Number(b.updatedAt || 0) -
        Number(a.updatedAt || 0)
      ).slice(0,40).map(route => ({
        sourceTabId:route.sourceTabId,
        telegramTabId:route.telegramTabId,
        stage:/^\d+(?:-\d+){1,2}$/.test(route.runStage || '')
          ? route.runStage : '',
        status:route.status,
        phase:route.phase,
        errorCategory:ctbReportErrorCategory(route.error),
        hasDiagnostic:!!route.diagnostic,
        hasJob:!!route.jobId,
        jobId:/^J[0-9]{4,}-[0-9]{6}-[0-9]{2}$/.test(route.jobId || '')
          ? route.jobId : '',
        uncertain:!!route.uncertainSendAt,
        completedAt:route.completedAt || 0,
        diagnosticCode:
          /^(telegram|gpt|job|report)_[a-z0-9_]{1,80}$/
            .test(route.diagnostic || '')
          ? route.diagnostic : '',
        recovery:!!route.recoveryUserKey,
        bounded:!!route.boundedOnly,
        cancelledJobReconciled:
          route.cancelledJobReconciled === true,
        cycle:route.chainCycle,
        createdAt:route.createdAt,
        updatedAt:route.updatedAt,
        lastHealthyAt:route.lastHealthyAt
      }));

      output.value = JSON.stringify({
        reportVersion:2,
        backgroundTrace:Array.isArray(data.ctb_background_trace_v2)
          ? data.ctb_background_trace_v2.slice(-120) : [],
        generatedAt:new Date().toISOString(),
        initialAuto:
          data.bridge_initial_auto_run_v1?.enabled === true,
        refresh:
          data.bridge_gpt_auto_refresh_v1?.enabled === true,
        routes,
        tabs:snapshots
      },null,2);

      output.hidden = false;

      try {
        await navigator.clipboard.writeText(output.value);
        status.textContent = '복사 완료';
      } catch {
        output.focus();
        output.select();

        status.textContent = document.execCommand('copy')
          ? '복사 완료'
          : '선택된 리포트를 직접 복사하세요';
      }
    } catch {
      status.textContent = '리포트 수집 실패';
    } finally {
      button.disabled = false;
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',ctbInitErrorReport
  );
} else {
  ctbInitErrorReport();
}
