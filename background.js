// background.js v5.0
// AI ↔ Telegram Bridge
// web.telegram.org DOM 방식으로 전송 (유저 계정으로 봇에 전달)

async function findTab(pattern) {
  const tabs = await chrome.tabs.query({ url: pattern });
  return tabs[0] || null;
}

async function findTelegramTab() {
  return findTab('https://web.telegram.org/*');
}

function getAiSourceSite(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return '';
    if (
      parsed.hostname === 'chatgpt.com' ||
      parsed.hostname === 'chat.openai.com'
    ) return 'chatgpt';
    if (parsed.hostname === 'claude.ai') return 'claude';
    if (parsed.hostname === 'gemini.google.com') return 'gemini';
  } catch (e) {}
  return '';
}

function isAiSourceUrl(url) {
  return !!getAiSourceSite(url);
}

function isAiUrl(url) {
  return isAiSourceUrl(url);
}

function isTelegramDestinationUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'web.telegram.org';
  } catch (e) {
    return false;
  }
}

async function findFirstAiTab() {
  const tabs = await chrome.tabs.query({
    url: ['https://chatgpt.com/*','https://chat.openai.com/*','https://claude.ai/*','https://gemini.google.com/*']
  });
  return tabs[0] || null;
}

function normalizeTabSourceUrl(value) {
  try {
    const url = new URL(value);
    return url.origin + url.pathname;
  } catch (e) {
    return '';
  }
}

async function resolveAiSourceTab(request, senderTabId) {
  const sourceAiTabId =
    Number(request?.sourceAiTabId || 0);

  const sourceAiUrl =
    normalizeTabSourceUrl(
      request?.sourceAiUrl || ''
    );

  const sourceAiTitle =
    String(
      request?.sourceAiTitle || ''
    ).trim();

  /*
   * Telegram 페이지에서 AI→Telegram을 누른 경우에는
   * 반드시 명시적으로 선택한 AI tab을 source로 사용한다.
   *
   * tab ID가 아직 유효하고 AI URL이며,
   * 저장된 source URL과도 일치하면 그 tab을 사용한다.
   */
  if (sourceAiTabId) {
    try {
      const selected =
        await chrome.tabs.get(
          sourceAiTabId
        );

      if (
        selected &&
        isAiSourceUrl(selected.url)
      ) {
        const selectedUrl =
          normalizeTabSourceUrl(
            selected.url
          );

        if (
          !sourceAiUrl ||
          selectedUrl === sourceAiUrl
        ) {
          return selected;
        }
      }
    } catch (e) {}

    /*
     * tab ID가 stale 되었거나,
     * ID는 존재하지만 저장된 대화 URL과 달라졌다면
     * ID를 그대로 신뢰하지 않는다.
     *
     * 저장된 AI conversation URL로만 복구한다.
     */
    if (!sourceAiUrl) {
      return null;
    }

    const openAiTabs =
      await chrome.tabs.query({
        url: [
          'https://chatgpt.com/*',
          'https://chat.openai.com/*',
          'https://claude.ai/*',
          'https://gemini.google.com/*'
        ]
      });

    const urlMatches =
      openAiTabs.filter(function(tab) {
        return (
          tab &&
          isAiSourceUrl(tab.url) &&
          normalizeTabSourceUrl(
            tab.url
          ) === sourceAiUrl
        );
      });

    if (urlMatches.length === 1) {
      return urlMatches[0];
    }

    if (
      urlMatches.length > 1 &&
      sourceAiTitle
    ) {
      const titleMatches =
        urlMatches.filter(function(tab) {
          return (
            String(tab.title || '').trim().replace(/ \[AI-TG 감지 (?:ON|OFF|탭OFF|대기|미확인) · 자동갱신 [-0-9 :]+ · 최근오류 [가-힣A-Za-z-]+\]$/,'') === sourceAiTitle.replace(/ \[AI-TG 감지 (?:ON|OFF|탭OFF|대기|미확인) · 자동갱신 [-0-9 :]+ · 최근오류 [가-힣A-Za-z-]+\]$/,'')
          );
        });

      if (titleMatches.length === 1) {
        return titleMatches[0];
      }
    }

    return null;
  }

  /*
   * 명시 source가 없는 경우에는
   * 현재 sender 자체가 AI 페이지일 때만 허용한다.
   *
   * Telegram sender는 절대로 fallback source가 될 수 없다.
   */
  if (senderTabId) {
    try {
      const senderTab =
        await chrome.tabs.get(
          senderTabId
        );

      if (
        senderTab &&
        isAiSourceUrl(senderTab.url)
      ) {
        return senderTab;
      }
    } catch (e) {}
  }

  return null;
}

async function sendToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (e) {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      await new Promise(r => setTimeout(r, 300));
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (e2) {
      throw new Error('탭에 연결할 수 없어요: ' + e2.message);
    }
  }
}

async function captureChatgptCodeByCopyButton(
  tabId,
  copyTrigger,
  options
) {
  const normalizedCopyTrigger =
    copyTrigger === 'queued'
      ? 'queued'
      : 'manual';
  const nativeWaitMs =
    Number.isFinite(options?.nativeWaitMs)
      ? Math.max(
          100,
          Math.min(
            5000,
            options.nativeWaitMs
          )
        )
      : 5000;
  let results;

  try {
    results =
      await chrome.scripting.executeScript({
      target: {
        tabId: tabId
      },
      world: 'MAIN',
      func: async function(
        copyTrigger,
        nativeWaitMs,
        strictExpectedText
      ) {
        const sleep =
          function(ms) {
            return new Promise(function(resolve) {
              setTimeout(resolve, ms);
            });
          };

        const normalize =
          function(value) {
            return String(value || '')
              .replace(/\r\n/g, '\n')
              .replace(/\r/g, '\n');
          };

        function normalizeRun(value) {
          return String(value || '')
            .replace(/\r\n?/g,'\n')
            .replace(/\u00a0/g,' ')
            .replace(/\u200b/g,'')
            .replace(/\n+$/g,'');
        }

        function readRunNode(node) {
          if (!node) return '';
          if (node.nodeType === 3) {
            return node.nodeValue || '';
          }

          if (node.nodeType !== 1) return '';
          if (node.tagName === 'BR') return '\n';

          if (node.matches(
            '[data-markdown-copy="exclude"]'
          )) return '';

          return Array.from(node.childNodes)
            .map(readRunNode)
            .join('');
        }

        function readNativeRunBlock(block) {
          const editor = block.querySelector(
            '[role="textbox"][aria-label="Edit code"]'
          ) || block.querySelector(
            '[role="textbox"][data-language]'
          ) || block.querySelector(
            '[contenteditable="true"][data-language]'
          );

          if (editor) {
            const lines = Array.from(
              editor.querySelectorAll('.cm-line')
            );

            if (lines.length) {
              return normalizeRun(
                lines.map(line =>
                  line.textContent || ''
                ).join('\n')
              );
            }

            if ((editor.textContent || '').trim()) {
              return normalizeRun(editor.textContent);
            }
          }

          const code = Array.from(
            block.querySelectorAll('pre code, code')
          ).find(node =>
            !node.closest(
              '[data-markdown-copy="exclude"]'
            )
          );

          return normalizeRun(readRunNode(code));
        }

        function selectNativeRunBlock(blocks,expected) {
          if (!expected) {
            return blocks[blocks.length-1] || null;
          }

          const valid = blocks.filter(block => {
            if (block.closest(
              '[hidden],[aria-hidden="true"],[inert]'
            )) return false;

            const lines =
              readNativeRunBlock(block).split('\n');

            return (
              lines[0]?.trim() === '/run' &&
              lines.at(-1)?.trim() === '실행해' &&
              lines.filter(line =>
                line.trim() === '실행해'
              ).length === 1
            );
          });

          return valid.length === 1 &&
            readNativeRunBlock(valid[0]) ===
              normalizeRun(expected)
            ? valid[0]
            : null;
        }

        const assistantCandidates =
          Array.from(
            document.querySelectorAll(
              '[data-chatgpt-search-unit-key$=":assistant"][data-chatgpt-search-message-ids], ' +
              'section[data-turn="assistant"], ' +
              '[data-message-author-role="assistant"]'
            )
          ).filter(function(node) {
            return node && node.isConnected;
          });

        if (!assistantCandidates.length) {
          return {
            ok: false,
            copyTrigger: copyTrigger,
            codeBlockFound: false,
            copyButtonFound: false,
            targetReady: false,
            targetReadyElapsedMs: 0,
            errorCode: 'CODE_BLOCK_NOT_FOUND',
            error:
              'ChatGPT 코드박스를 찾지 못했습니다.'
          };
        }

        const assistant =
          assistantCandidates[
            assistantCandidates.length - 1
          ];

        const turn =
          assistant.closest('[data-turn-key]') ||
          assistant.closest(
            '[data-testid^="conversation-turn-"]'
          ) ||
          assistant.closest('article') ||
          assistant;

        const blocks =
          Array.from(
            turn.querySelectorAll(
              '[data-markdown-copy="code-block"]'
            )
          ).filter(function(node) {
            return node && node.isConnected;
          });

        if (!blocks.length) {
          return {
            ok: false,
            copyTrigger: copyTrigger,
            codeBlockFound: false,
            copyButtonFound: false,
            targetReady: false,
            targetReadyElapsedMs: 0,
            errorCode: 'CODE_BLOCK_NOT_FOUND',
            error:
              'ChatGPT 코드박스를 찾지 못했습니다.'
          };
        }

        const block = selectNativeRunBlock(
          blocks,strictExpectedText
        );

        if (!block) {
          return {
            ok:false,
            copyTrigger,
            codeBlockFound:false,
            copyButtonFound:false,
            targetReady:false,
            targetReadyElapsedMs:0,
            errorCode:'CODE_BLOCK_NOT_FOUND',
            error:'유일한 실행 지침 복사 대상 미확인'
          };
        }

        const exactSelectors = [
          'button[data-testid="copy-code-button"]',
          '[data-testid="copy-code-button"]',
          'button[aria-label*="Copy code" i]',
          'button[aria-label*="코드 복사"]',
          'button[title*="Copy code" i]',
          'button[title*="코드 복사"]'
        ];

        let copyButton = null;

        for (const selector of exactSelectors) {
          const candidate =
            block.querySelector(selector);

          if (candidate) {
            copyButton = candidate;
            break;
          }
        }

        if (!copyButton) {
          copyButton =
            Array.from(
              block.querySelectorAll('button')
            ).find(function(button) {
              const label =
                [
                  button.getAttribute(
                    'aria-label'
                  ),
                  button.getAttribute('title'),
                  button.getAttribute(
                    'data-testid'
                  ),
                  button.textContent
                ]
                  .filter(Boolean)
                  .join(' ')
                  .toLowerCase();

              return (
                label.includes('copy') ||
                label.includes('복사')
              );
            }) || null;
        }

        if (!copyButton) {
          return {
            ok: false,
            copyTrigger: copyTrigger,
            codeBlockFound: true,
            copyButtonFound: false,
            targetReady: false,
            targetReadyElapsedMs: 0,
            errorCode: 'COPY_BUTTON_NOT_FOUND',
            error:
              'ChatGPT 복사 버튼을 찾지 못했습니다.'
          };
        }

        async function waitForStableCodeCopyTarget(
          turn,
          block,
          copyButton
        ) {
          const startedAt = Date.now();
          const deadline = startedAt + 4500;

          let previousText = null;
          let stableSince = 0;

          while (Date.now() < deadline) {
            const currentBlocks = Array.from(
              turn.querySelectorAll(
                '[data-markdown-copy="code-block"]'
              )
            ).filter(function(node) {
              return node && node.isConnected;
            });

            const lastBlock = selectNativeRunBlock(
              currentBlocks,strictExpectedText
            );

            const attached =
              block.isConnected &&
              copyButton.isConnected &&
              lastBlock === block &&
              block.contains(copyButton);

            const disabled =
              copyButton.disabled === true ||
              copyButton.getAttribute(
                'aria-disabled'
              ) === 'true';

            const rect =
              copyButton.getBoundingClientRect();

            const style =
              getComputedStyle(copyButton);

            const visible =
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== 'none' &&
              style.visibility !== 'hidden';

            const renderedText =
              String(block.textContent || '');

            const ready =
              attached &&
              !disabled &&
              visible &&
              renderedText.trim().length > 0;

            if (ready) {
              if (
                renderedText === previousText
              ) {
                if (
                  stableSince &&
                  Date.now() - stableSince >= 700
                ) {
                  return {
                    ok: true,
                    elapsed: Date.now() - startedAt
                  };
                }
              } else {
                previousText = renderedText;
                stableSince = Date.now();
              }
            } else {
              previousText = null;
              stableSince = 0;
            }

            await sleep(100);
          }

          return {
            ok: false,
            elapsed: Date.now() - startedAt,
            error:
              'CODE_COPY_TARGET_NOT_STABLE'
          };
        }

        const copyTargetReady =
          await waitForStableCodeCopyTarget(
            turn,
            block,
            copyButton
          );

        if (!copyTargetReady.ok) {
          return {
            ok: false,
            copyTrigger: copyTrigger,
            codeBlockFound: true,
            copyButtonFound: true,
            targetReady: false,
            targetReadyElapsedMs:
              copyTargetReady.elapsed,
            errorCode:
              'CODE_COPY_TARGET_NOT_STABLE',
            error:
              'ChatGPT 코드박스 준비 상태를 확인하지 못했습니다.'
          };
        }

        const targetReadyElapsedMs =
          copyTargetReady.elapsed;

        function createSourceEvidence() {
          const codeNode =
            block.querySelector('pre code') ||
            block.querySelector('code') ||
            block.querySelector('pre') ||
            block.querySelector('.cm-content');

          if (!codeNode) {
            return {
              fragments: [],
              fullText: '',
              fullTextVerified: false
            };
          }

          const evidenceText =
            normalize(codeNode.textContent || '');
          const virtualized = !!block.querySelector(
            '.cm-editor, .cm-scroller, .cm-content, .cm-line'
          );
          const fragments = [];
          const addFragment = function(value) {
            const fragment = String(value || '').trim();

            if (
              fragment.length >= 3 &&
              !fragments.includes(fragment)
            ) {
              fragments.push(fragment);
            }
          };
          const lines = evidenceText
            .split('\n')
            .filter(function(line) {
              return line.trim().length >= 3;
            });

          if (lines.length) {
            addFragment(lines[0]);
            addFragment(
              lines[Math.floor(lines.length / 2)]
            );
            addFragment(lines[lines.length - 1]);
          }

          if (
            fragments.length < 2 &&
            evidenceText.trim().length >= 16
          ) {
            const compact = evidenceText.trim();
            addFragment(compact.slice(0, 8));
            addFragment(compact.slice(-8));
          }

          return {
            fragments: fragments.slice(0, 3),
            fullText:
              virtualized ? '' : evidenceText,
            fullTextVerified:
              !virtualized && !!evidenceText.trim()
          };
        }

        function getCopyFeedbackState() {
          return JSON.stringify({
            ariaLabel:
              copyButton.getAttribute('aria-label') || '',
            title:
              copyButton.getAttribute('title') || '',
            state:
              copyButton.getAttribute('data-state') || '',
            pressed:
              copyButton.getAttribute('aria-pressed') || '',
            text: copyButton.textContent || '',
            html: copyButton.innerHTML || ''
          });
        }

        const sourceEvidence =
          createSourceEvidence();
        const feedbackStateBefore =
          getCopyFeedbackState();
        let copyClicked = false;
        let copyFeedbackObserved = false;

        let capturedText = '';
        let captureSource = '';
        let captureError = '';
        let failureCode = '';
        let emptyCaptureObserved = false;
        let restoreFailed = false;
        const pendingCaptureTasks = new Set();
        const restoreHooks = [];

        function acceptCapturedText(value, source) {
          const text = normalize(value);

          if (!text.trim()) {
            emptyCaptureObserved = true;
            return false;
          }

          capturedText = text;
          captureSource = source;

          return true;
        }

        async function readClipboardItems(items) {
          if (!Array.isArray(items)) {
            return false;
          }

          for (const item of items) {
            if (
              !item ||
              !Array.isArray(item.types) ||
              !item.types.includes('text/plain') ||
              typeof item.getType !== 'function'
            ) {
              continue;
            }

            try {
              const blob =
                await item.getType('text/plain');

              if (
                !blob ||
                typeof blob.text !== 'function'
              ) {
                continue;
              }

              const value = await blob.text();

              if (
                acceptCapturedText(
                  value,
                  'clipboard.write'
                )
              ) {
                return true;
              }
            } catch (error) {
              captureError =
                error?.message ||
                'ClipboardItem 텍스트 읽기 실패';
              failureCode = 'COPY_TEXT_UNVERIFIED';
            }
          }

          return false;
        }

        function trackCaptureTask(task) {
          const tracked = Promise.resolve(task)
            .catch(function(error) {
              captureError =
                error?.message ||
                '비동기 클립보드 읽기 실패';
              failureCode = 'COPY_TEXT_UNVERIFIED';
              return false;
            })
            .finally(function() {
              pendingCaptureTasks.delete(tracked);
            });

          pendingCaptureTasks.add(tracked);
          return tracked;
        }

        function hookMethod(target, key, replacement) {
          if (
            !target ||
            typeof target[key] !== 'function'
          ) {
            return false;
          }

          const hadOwn =
            Object.prototype.hasOwnProperty.call(
              target,
              key
            );
          const descriptor =
            Object.getOwnPropertyDescriptor(
              target,
              key
            );
          let installed = false;

          try {
            Object.defineProperty(
              target,
              key,
              {
                configurable: true,
                enumerable:
                  descriptor?.enumerable === true,
                writable: true,
                value: replacement
              }
            );
            installed = target[key] === replacement;
          } catch (error) {
            try {
              target[key] = replacement;
              installed = target[key] === replacement;
            } catch (assignmentError) {
              installed = false;
            }
          }

          if (!installed) return false;

          restoreHooks.push({
            target: target,
            key: key,
            hadOwn: hadOwn,
            descriptor: descriptor
          });

          return true;
        }

        function restoreClipboardHooks() {
          for (
            let index = restoreHooks.length - 1;
            index >= 0;
            index -= 1
          ) {
            const hook = restoreHooks[index];

            try {
              if (hook.hadOwn) {
                Object.defineProperty(
                  hook.target,
                  hook.key,
                  hook.descriptor
                );
              } else {
                const removed =
                  delete hook.target[hook.key];

                if (!removed) {
                  restoreFailed = true;
                }
              }
            } catch (error) {
              restoreFailed = true;
            }
          }
        }

        const onCopy =
          function(event) {
            try {
              acceptCapturedText(
                event.clipboardData?.getData(
                  'text/plain'
                ),
                'copy.event'
              );
            } catch (error) {
              captureError =
                error?.message ||
                'copy 이벤트 텍스트 읽기 실패';
            }
          };

        const onCopyCapture =
          function(event) {
            trackCaptureTask(
              Promise.resolve().then(function() {
                try {
                  return acceptCapturedText(
                    event.clipboardData?.getData(
                      'text/plain'
                    ),
                    'copy.event'
                  );
                } catch (error) {
                  captureError =
                    error?.message ||
                    'copy 이벤트 텍스트 읽기 실패';
                  return false;
                }
              })
            );
          };

        document.addEventListener(
          'copy',
          onCopyCapture,
          true
        );

        document.addEventListener(
          'copy',
          onCopy,
          false
        );

        const clipboard =
          navigator.clipboard;

        const clipboardProto =
          clipboard
            ? Object.getPrototypeOf(
                clipboard
              )
            : null;

        const writeTextHook = function(value) {
          acceptCapturedText(
            value,
            'clipboard.writeText'
          );

          return Promise.resolve();
        };

        const writeHook = function(items) {
          return trackCaptureTask(
            readClipboardItems(items)
          );
        };

        const writeTextHooked =
          hookMethod(
            clipboard,
            'writeText',
            writeTextHook
          ) ||
          hookMethod(
            clipboardProto,
            'writeText',
            writeTextHook
          );

        const writeHooked =
          hookMethod(
            clipboard,
            'write',
            writeHook
          ) ||
          hookMethod(
            clipboardProto,
            'write',
            writeHook
          );

        try {
          try {
            if (strictExpectedText) {
              const currentBlocks = Array.from(
                turn.querySelectorAll(
                  '[data-markdown-copy="code-block"]'
                )
              ).filter(node => node?.isConnected);

              if (
                selectNativeRunBlock(
                  currentBlocks,strictExpectedText
                ) !== block ||
                !copyButton.isConnected ||
                !block.contains(copyButton)
              ) {
                throw new Error(
                  '복사 직전 실행 지침 변경'
                );
              }
            }

            copyButton.click();
            copyClicked = true;
          } catch (error) {
            failureCode = 'COPY_EXCEPTION';
            captureError =
              error?.message ||
              '복사 버튼 클릭 실패';
          }

          const deadline =
            Date.now() + nativeWaitMs;

          while (
            !capturedText &&
            failureCode !== 'COPY_EXCEPTION' &&
            Date.now() < deadline
          ) {
            if (
              getCopyFeedbackState() !==
              feedbackStateBefore
            ) {
              copyFeedbackObserved = true;
            }

            if (pendingCaptureTasks.size) {
              await Promise.race([
                Promise.allSettled(
                  Array.from(pendingCaptureTasks)
                ),
                sleep(50)
              ]);
            } else {
              await sleep(50);
            }
          }
        } finally {
          document.removeEventListener(
            'copy',
            onCopyCapture,
            true
          );

          document.removeEventListener(
            'copy',
            onCopy,
            false
          );

          restoreClipboardHooks();
        }

        if (restoreFailed) {
          return {
            ok: false,
            copyTrigger: copyTrigger,
            codeBlockFound: true,
            copyButtonFound: true,
            targetReady: true,
            targetReadyElapsedMs:
              targetReadyElapsedMs,
            copyClicked: copyClicked,
            copyFeedbackObserved:
              copyFeedbackObserved,
            sourceEvidence: sourceEvidence,
            errorCode: 'COPY_EXCEPTION',
            captureSource: captureSource,
            capturedLength: capturedText.length,
            error:
              '코드 복사 처리를 안전하게 복원하지 못했습니다.'
          };
        }

        if (!capturedText) {
          const unsupported =
            !writeTextHooked &&
            !writeHooked;
          const errorCode =
            failureCode ||
            (
              unsupported
                ? 'COPY_API_UNSUPPORTED'
                : emptyCaptureObserved
                  ? 'COPY_TEXT_EMPTY'
                : captureError
                  ? 'COPY_TEXT_UNVERIFIED'
                  : 'COPY_TIMEOUT'
            );
          const error =
            errorCode === 'COPY_API_UNSUPPORTED'
              ? '코드 복사 API를 확인하지 못했습니다.'
              : errorCode === 'COPY_TEXT_EMPTY'
                ? '코드 복사 결과가 비어 있어 전송하지 않았습니다.'
              : errorCode === 'COPY_TEXT_UNVERIFIED'
                ? '코드 원문 전체를 확인하지 못해 전송하지 않았습니다.'
                : errorCode === 'COPY_EXCEPTION'
                  ? 'ChatGPT 코드 복사 중 오류가 발생했습니다.'
                  : '코드 복사 결과를 확인하지 못했습니다.';

          return {
            ok: false,
            copyTrigger: copyTrigger,
            codeBlockFound: true,
            copyButtonFound: true,
            targetReady: true,
            targetReadyElapsedMs:
              targetReadyElapsedMs,
            copyClicked: copyClicked,
            copyFeedbackObserved:
              copyFeedbackObserved,
            sourceEvidence: sourceEvidence,
            errorCode: errorCode,
            captureSource: captureSource,
            capturedLength: 0,
            captureError: captureError,
            error: error
          };
        }

        return {
          ok: true,
          text: capturedText,
          copyTrigger: copyTrigger,
          codeBlockFound: true,
          copyButtonFound: true,
          targetReady: true,
          targetReadyElapsedMs:
            targetReadyElapsedMs,
          copyClicked: copyClicked,
          copyFeedbackObserved:
            copyFeedbackObserved,
          sourceEvidence: sourceEvidence,
          errorCode: '',
          captureSource: captureSource,
          capturedLength: capturedText.length,
          domFallbackUsed: false
        };
      },
      args: [
        normalizedCopyTrigger,
        nativeWaitMs,
        options?.strictExpectedText || ''
      ]
    });
  } catch (error) {
    console.warn('[CTB native code copy]', {
      stage: 'execute_script',
      copyTrigger: normalizedCopyTrigger,
      codeBlockFound: false,
      copyButtonFound: false,
      targetReady: false,
      targetReadyElapsedMs: 0,
      captureSource: '',
      capturedLength: 0,
      failureCode: 'COPY_EXCEPTION'
    });

    throw new Error(
      'ChatGPT 코드 복사 중 오류가 발생했습니다.'
    );
  }

  const result =
    results?.[0]?.result;

  if (!result?.ok) {
    console.warn('[CTB native code copy]', {
      stage: 'capture',
      copyTrigger:
        result?.copyTrigger ||
        normalizedCopyTrigger,
      codeBlockFound:
        result?.codeBlockFound === true,
      copyButtonFound:
        result?.copyButtonFound === true,
      targetReady:
        result?.targetReady === true,
      targetReadyElapsedMs:
        Number(
          result?.targetReadyElapsedMs || 0
        ),
      captureSource: result?.captureSource || '',
      capturedLength:
        Number(result?.capturedLength || 0),
      failureCode:
        result?.errorCode || 'COPY_EXCEPTION'
    });

    const captureFailure = new Error(
      result?.error ||
      'ChatGPT 코드 복사에 실패했습니다.'
    );

    captureFailure.ctbNativeCopy = result || null;

    throw captureFailure;
  }

  console.info('[CTB native code copy]', {
    stage: 'capture',
    copyTrigger:
      result.copyTrigger ||
      normalizedCopyTrigger,
    nativeCaptureSucceeded: true,
    nativeCopyClicked:
      result.copyClicked === true,
    copyFeedbackObserved:
      result.copyFeedbackObserved === true,
    clipboardReadBeforeSucceeded: null,
    clipboardReadAfterSucceeded: null,
    clipboardChanged: null,
    sourceEvidenceMatched: null,
    codeBlockFound:
      result.codeBlockFound === true,
    copyButtonFound:
      result.copyButtonFound === true,
    targetReady:
      result.targetReady === true,
    targetReadyElapsedMs:
      Number(
        result.targetReadyElapsedMs || 0
      ),
    captureSource: result.captureSource || '',
    capturedLength: Number(result.capturedLength || 0),
    failureCode: ''
  });

  return {
    text: result.text,
    details: result
  };
}

async function ctbReadChatgptClipboardText(
  tabId,
  timeoutMs
) {
  const readTimeoutMs =
    Number.isFinite(timeoutMs)
      ? Math.max(
          100,
          Math.min(5000, timeoutMs)
        )
      : 5000;

  try {
    const results =
      await chrome.scripting.executeScript({
        target: {
          tabId: tabId
        },
        world: 'ISOLATED',
        func: async function(readTimeoutMs) {
          if (
            !navigator.clipboard ||
            typeof navigator.clipboard.readText !==
              'function'
          ) {
            return {
              ok: false,
              code: 'CLIPBOARD_READ_UNAVAILABLE'
            };
          }

          try {
            const text =
              await Promise.race([
                navigator.clipboard.readText(),
                new Promise(function(
                  resolve,
                  reject
                ) {
                  setTimeout(function() {
                    reject(
                      new Error(
                        'CLIPBOARD_READ_TIMEOUT'
                      )
                    );
                  }, readTimeoutMs);
                })
              ]);

            return {
              ok: true,
              text: String(text ?? '')
            };
          } catch (error) {
            return {
              ok: false,
              code:
                error?.message ===
                  'CLIPBOARD_READ_TIMEOUT'
                  ? 'CLIPBOARD_READ_TIMEOUT'
                  : 'CLIPBOARD_READ_DENIED',
              errorName:
                String(error?.name || '')
            };
          }
        },
        args: [readTimeoutMs]
      });

    return results?.[0]?.result || {
      ok: false,
      code: 'CLIPBOARD_READ_NO_RESULT'
    };
  } catch (error) {
    return {
      ok: false,
      code: 'CLIPBOARD_READ_EXCEPTION',
      errorName:
        String(error?.name || '')
    };
  }
}

function ctbNormalizeClipboardText(value) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function ctbVerifyClipboardSource(text, evidence) {
  const normalized =
    ctbNormalizeClipboardText(text);
  const fragments = Array.isArray(evidence?.fragments)
    ? evidence.fragments
        .map(ctbNormalizeClipboardText)
        .filter(function(fragment) {
          return fragment.trim().length >= 3;
        })
    : [];
  const fragmentsMatched =
    fragments.length >= 2 &&
    fragments.every(function(fragment) {
      return normalized.includes(fragment);
    });
  const fullText =
    ctbNormalizeClipboardText(
      evidence?.fullText || ''
    );
  const fullTextMatched = !!(
    evidence?.fullTextVerified === true &&
    fullText.trim() &&
    normalized === fullText
  );

  return {
    matched:
      fullTextMatched || fragmentsMatched,
    fullTextMatched: fullTextMatched,
    fragmentsMatched: fragmentsMatched
  };
}

function ctbClipboardFailureMessage(code) {
  if (code === 'CLIPBOARD_READ_DENIED') {
    return '클립보드 읽기 권한이 없어 코드를 확인하지 못했습니다. [CLIPBOARD_READ_DENIED]';
  }

  if (
    code === 'CLIPBOARD_READ_UNAVAILABLE' ||
    code === 'CLIPBOARD_READ_TIMEOUT' ||
    code === 'CLIPBOARD_READ_NO_RESULT' ||
    code === 'CLIPBOARD_READ_EXCEPTION'
  ) {
    return '코드 복사 결과를 확인하지 못했습니다. [' + code + ']';
  }

  if (code === 'CLIPBOARD_EMPTY') {
    return '클립보드의 코드 복사 결과가 비어 있습니다. [CLIPBOARD_EMPTY]';
  }

  if (code === 'CLIPBOARD_UNCHANGED_UNVERIFIED') {
    return '변경되지 않은 클립보드가 현재 코드박스의 결과인지 확인하지 못했습니다. [CLIPBOARD_UNCHANGED_UNVERIFIED]';
  }

  return '코드는 복사됐지만 현재 코드박스와의 일치를 확인하지 못했습니다. [CLIPBOARD_SOURCE_UNVERIFIED]';
}

let ctbChatgptCodeCaptureBusy = false;

function ctbTransferNow() {
  return (
    typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
  )
    ? performance.now()
    : Date.now();
}

async function ctbCaptureChatgptCodeWithFallback(
  sourceAiTab,
  copyTrigger,
  timing,
  strictExpectedText = ''
) {
  const normalizedCopyTrigger =
    copyTrigger === 'queued'
      ? 'queued'
      : 'manual';

  if (ctbChatgptCodeCaptureBusy) {
    throw new Error(
      '다른 ChatGPT 코드 복사 요청을 처리 중입니다.'
    );
  }

  ctbChatgptCodeCaptureBusy = true;

  let before = null;
  let nativeFailure = null;

  try {
    const beforeStartedAt = ctbTransferNow();

    before =
      await ctbReadChatgptClipboardText(
        sourceAiTab.id,
        1200
      );

    timing.clipboardBeforeMs =
      ctbTransferNow() - beforeStartedAt;

    const nativeStartedAt = ctbTransferNow();

    try {
      const nativeResult =
        await captureChatgptCodeByCopyButton(
        sourceAiTab.id,
        normalizedCopyTrigger,
        {
          nativeWaitMs:
            before?.ok === true
              ? 650
              : 5000,
          strictExpectedText
        }
      );

      timing.copyTargetReadyMs = Number(
        nativeResult?.details
          ?.targetReadyElapsedMs || 0
      );
      timing.nativeCaptureMs = Math.max(
        0,
        ctbTransferNow() - nativeStartedAt -
          timing.copyTargetReadyMs
      );

      return nativeResult.text;
    } catch (error) {
      nativeFailure = error?.ctbNativeCopy || null;

      timing.copyTargetReadyMs = Number(
        nativeFailure?.targetReadyElapsedMs || 0
      );
      timing.nativeCaptureMs = Math.max(
        0,
        ctbTransferNow() - nativeStartedAt -
          timing.copyTargetReadyMs
      );

      const fallbackCodes = [
        'COPY_API_UNSUPPORTED',
        'COPY_TEXT_EMPTY',
        'COPY_TIMEOUT',
        'COPY_TEXT_UNVERIFIED'
      ];

      if (
        !nativeFailure ||
        nativeFailure.codeBlockFound !== true ||
        nativeFailure.copyButtonFound !== true ||
        nativeFailure.targetReady !== true ||
        nativeFailure.copyClicked !== true ||
        !fallbackCodes.includes(
          nativeFailure.errorCode
        )
      ) {
        throw error;
      }
    }

    const afterStartedAt = ctbTransferNow();
    const afterDeadline = afterStartedAt + 2000;
    let after = null;

    while (ctbTransferNow() < afterDeadline) {
      const remaining =
        afterDeadline - ctbTransferNow();

      after =
        await ctbReadChatgptClipboardText(
          sourceAiTab.id,
          Math.min(1500, remaining)
        );

      if (!after?.ok) break;

      const currentAfterText =
        ctbNormalizeClipboardText(after.text);
      const currentBeforeText = before?.ok
        ? ctbNormalizeClipboardText(before.text)
        : '';
      const currentVerification =
        ctbVerifyClipboardSource(
          currentAfterText,
          nativeFailure?.sourceEvidence
        );
      const unchangedVerified =
        currentVerification.fullTextMatched ||
        (
          nativeFailure?.copyFeedbackObserved === true &&
          currentVerification.fragmentsMatched
        );

      if (
        currentAfterText !== currentBeforeText ||
        unchangedVerified
      ) {
        break;
      }

      await new Promise(function(resolve) {
        setTimeout(resolve, 125);
      });
    }

    timing.clipboardAfterMs =
      ctbTransferNow() - afterStartedAt;

    const currentTab =
      await chrome.tabs.get(sourceAiTab.id);

    if (
      !currentTab ||
      !isAiSourceUrl(currentTab.url) ||
      normalizeTabSourceUrl(currentTab.url) !==
        normalizeTabSourceUrl(sourceAiTab.url)
    ) {
      throw new Error(
        '코드 복사 중 원본 ChatGPT 대화가 변경되었습니다.'
      );
    }

    let failureCode = '';

    if (!before?.ok) {
      failureCode =
        before?.code ||
        'CLIPBOARD_READ_NO_RESULT';
    } else if (!after?.ok) {
      failureCode =
        after?.code ||
        'CLIPBOARD_READ_NO_RESULT';
    }

    const beforeText = before?.ok
      ? ctbNormalizeClipboardText(before.text)
      : '';
    const afterText = after?.ok
      ? ctbNormalizeClipboardText(after.text)
      : '';
    const clipboardChanged = !!(
      before?.ok &&
      after?.ok &&
      beforeText !== afterText
    );
    const verificationStartedAt =
      ctbTransferNow();
    const sourceVerification =
      ctbVerifyClipboardSource(
        afterText,
        nativeFailure?.sourceEvidence
      );

    if (
      !failureCode &&
      !afterText.trim()
    ) {
      failureCode = 'CLIPBOARD_EMPTY';
    }

    if (!failureCode) {
      if (clipboardChanged) {
        if (!sourceVerification.matched) {
          failureCode =
            'CLIPBOARD_SOURCE_UNVERIFIED';
        }
      } else if (
        !sourceVerification.fullTextMatched &&
        !(
          nativeFailure?.copyFeedbackObserved === true &&
          sourceVerification.fragmentsMatched
        )
      ) {
        failureCode =
          'CLIPBOARD_UNCHANGED_UNVERIFIED';
      }
    }

    timing.sourceVerificationMs =
      ctbTransferNow() - verificationStartedAt;

    console.info('[CTB clipboard fallback]', {
      copyTrigger: normalizedCopyTrigger,
      nativeCaptureSucceeded: false,
      nativeCopyClicked:
        nativeFailure?.copyClicked === true,
      copyFeedbackObserved:
        nativeFailure?.copyFeedbackObserved === true,
      clipboardReadBeforeSucceeded:
        before?.ok === true,
      clipboardReadAfterSucceeded:
        after?.ok === true,
      clipboardChanged: clipboardChanged,
      sourceEvidenceMatched:
        sourceVerification.matched,
      capturedLength:
        failureCode ? 0 : afterText.length,
      failureCode: failureCode
    });

    if (failureCode) {
      const error = new Error(
        ctbClipboardFailureMessage(
          failureCode
        )
      );

      error.ctbClipboardCode = failureCode;
      throw error;
    }

    return String(after.text ?? '');
  } finally {
    ctbChatgptCodeCaptureBusy = false;
  }
}

const CTB_RETURN_VERSION = '061-8';
const CTB_RETURN_KEY = 'bridge_auto_return_routes';
const CTB_CHAIN_APPROVAL_LINE_BG = '실행해';

function ctbChainNormalizeRunText(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u200b/g, '')
    .replace(/\n+$/g, '');
}

function ctbChainValidateRunText(value) {
  const text = ctbChainNormalizeRunText(value);
  const lines = text.split('\n');

  return !!(
    text.trim() &&
    lines[0]?.trim() === '/run' &&
    lines[lines.length - 1]?.trim() ===
      CTB_CHAIN_APPROVAL_LINE_BG &&
    lines.filter(function(line) {
      return line.trim() === CTB_CHAIN_APPROVAL_LINE_BG;
    }).length === 1
  );
}

const CTB_RUN_DISPATCH_PREFIX =
  'bridge_run_dispatch_v1_';

const ctbActiveRunDispatches = new Set();

let ctbRunDispatchTail = Promise.resolve();

function ctbQueueRunDispatch(operation) {
  const pending =
    ctbRunDispatchTail.then(operation, operation);

  ctbRunDispatchTail =
    pending.catch(function() {});

  return pending;
}

async function ctbGetRunDispatchKey(
  conversationUrl,
  text
) {
  const conversation =
    ctbReturnConversationUrl(conversationUrl);

  const normalized =
    ctbChainNormalizeRunText(text);

  if (
    !conversation ||
    !ctbChainValidateRunText(normalized)
  ) {
    return '';
  }

  const bytes = new TextEncoder().encode(
    JSON.stringify([conversation, normalized])
  );

  const hash = await crypto.subtle.digest(
    'SHA-256',
    bytes
  );

  return CTB_RUN_DISPATCH_PREFIX +
    Array.from(new Uint8Array(hash))
      .map(value => value.toString(16).padStart(2, '0'))
      .join('');
}

async function ctbClaimRunDispatch(
  sourceAiTab,
  text,
  autoSend,
  strictRun
) {
  const applicable =
    autoSend === true &&
    getAiSourceSite(sourceAiTab?.url) === 'chatgpt';

  const key = applicable
    ? await ctbGetRunDispatchKey(sourceAiTab.url, text)
    : '';

  if (!key) {
    return strictRun === true
      ? {
          ok: false,
          key: '',
          error: '자동 실행 지침 식별 실패'
        }
      : {ok: true, key: ''};
  }

  return ctbQueueRunDispatch(async function() {
    if (ctbActiveRunDispatches.has(key)) {
      return {
        ok: false,
        key: '',
        error: '동일 실행 지침 전송이 진행 중입니다.'
      };
    }

    const stored =
      await chrome.storage.local.get(key);

    if (
      strictRun === true &&
      Object.prototype.hasOwnProperty.call(stored, key)
    ) {
      return {
        ok: false,
        key: '',
        error: '이미 전송 시도한 실행 지침입니다. 자동 재전송을 차단했습니다.'
      };
    }

    // 반드시 실제 전송 요청보다 먼저 영구 저장한다.
    // 저장 실패 시 전송을 허용하지 않는다.
    await chrome.storage.local.set({
      [key]: {
        version: 1,
        attemptedAt: Date.now()
      }
    });

    ctbActiveRunDispatches.add(key);

    return {
      ok: true,
      key: key
    };
  });
}

function ctbReleaseRunDispatch(key) {
  if (key) {
    ctbActiveRunDispatches.delete(key);
  }
}

async function ctbSendTelegramTransfer(
  tabId,
  message
) {
  if (message.autoSend === true) {
    // 실제 전송 요청은 정확히 한 번만 호출.
    // 응답 오류가 발생해도 재호출하지 않는다.
    return chrome.tabs.sendMessage(tabId, message);
  }

  // 기존 수동 붙여넣기 전용 동작 유지.
  return sendToTab(tabId, message);
}

const CTB_AUTO_RETURN_WATCH_ALARM =
  'ctb-auto-return-watch-061';
const CTB_AUTO_RETURN_WATCH_STATUSES = new Set([
  'sending',
  'awaiting_job',
  'awaiting_result',
  'awaiting_gpt'
]);

let ctbReturnDeliveryBusy = false;
let ctbReturnMutationTail = Promise.resolve();

function ctbQueueReturnMutation(operation) {
  const pending = ctbReturnMutationTail.then(operation, operation);

  ctbReturnMutationTail = pending.catch(function() {});

  return pending;
}

const CTB_JOB_SLOT_WAIT_MS = 90000;
const CTB_JOB_SLOT_POLL_MS = 750;
let ctbJobSlotTail = Promise.resolve();
const ctbJobSlotPendingSources = new Set();

let ctbTraceWriteTail = Promise.resolve();

function ctbTraceRoute(route) {
  return route ? {
    sourceTabId:route.sourceTabId,
    telegramTabId:route.telegramTabId,
    createdAt:route.createdAt,
    stage:/^[0-9]+(?:-[0-9]+){1,2}$/.test(route.runStage || '')
      ? route.runStage : '',
    jobId:/^J[0-9]{4,}-[0-9]{6}-[0-9]{2,}$/.test(route.jobId || '')
      ? route.jobId : '',
    status:route.status,
    phase:route.phase,
    uncertain:!!route.uncertainSendAt,
    completedAt:route.completedAt || 0
  } : null;
}

function ctbTraceBackground(event,detail) {
  try {
    const item = {at:Date.now(),event,...detail};
    ctbTraceWriteTail = ctbTraceWriteTail.then(async()=>{
      const key = 'ctb_background_trace_v2';
      const stored = await chrome.storage.local.get(key);
      const events = Array.isArray(stored[key])
        ? stored[key] : [];
      await chrome.storage.local.set({
        [key]:[...events,item].slice(-120)
      });
    }).catch(()=>{});
  } catch {}
}

function ctbJobSlotGate(routes,slot,observed) {
  const related = routes.filter(route =>
    route.telegramTabId === slot.telegramTabId &&
    (!route.telegramChatKey || route.telegramChatKey === slot.chatKey)
  );

  for (const token of observed) {
    const route = related.find(item => item.token === token);
    if (!route || route.status === 'cancelled' ||
        (!route.jobId && !['sending','awaiting_job'].includes(route.status))) {
      return {state:'blocked',reason:'선행 RUN의 Job 등록 실패 또는 취소'};
    }
  }

  if (related.some(route =>
    !route.jobId && ['ambiguous','delivery_failed','awaiting_result',
      'delivering','awaiting_gpt'].includes(route.status)
  )) {
    return {state:'blocked',reason:'이전 RUN의 Job 연결 상태 불명확'};
  }

  const pending = related.filter(route =>
    ['sending','awaiting_job'].includes(route.status)
  );
  if (pending.length) {
    return {state:'waiting',tokens:pending.map(route => route.token)};
  }
  return {state:'ready'};
}

async function ctbPrepareJobSlot(request) {
  const source = await resolveAiSourceTab(
    request.sourceRequest,request.senderTabId
  );
  const tg = await findTelegramTab();
  if (!source || !tg || !isAiSourceUrl(source.url) ||
      !isTelegramDestinationUrl(tg.url)) return null;

  const sourceReply = await sendToTab(source.id,{
    action:'ctbJobSlotSnapshot',kind:request.kind,
    userKey:request.userKey || ''
  });
  const snapshot = sourceReply?.snapshot;
  if (!snapshot || normalizeTabSourceUrl(snapshot.sourceUrl) !==
      normalizeTabSourceUrl(source.url)) return null;

  const connection = await sendToTab(tg.id,{
    action:'getTelegramRouteContext'
  });
  if (!connection?.chatKey) return null;

  return {
    requestId:crypto.randomUUID(),sourceTabId:source.id,
    sourceUrl:normalizeTabSourceUrl(source.url),telegramTabId:tg.id,
    chatKey:connection.chatKey,snapshot,kind:request.kind,
    userKey:request.userKey || ''
  };
}

async function ctbValidateJobSlot(slot) {
  try {
    const source = await chrome.tabs.get(slot.sourceTabId);
    const tg = await findTelegramTab();
    if (source.discarded || normalizeTabSourceUrl(source.url) !== slot.sourceUrl ||
        !tg || tg.id !== slot.telegramTabId ||
        !isTelegramDestinationUrl(tg.url)) return false;

    const current = await sendToTab(source.id,{
      action:'ctbJobSlotSnapshot',kind:slot.kind,userKey:slot.userKey
    });
    if (JSON.stringify(current?.snapshot) !== JSON.stringify(slot.snapshot)) {
      return false;
    }
    const connection = await sendToTab(tg.id,{
      action:'getTelegramRouteContext'
    });
    return connection?.chatKey === slot.chatKey;
  } catch {
    return false;
  }
}

async function ctbNotifyJobSlot(slot,waiting) {
  try {
    await chrome.tabs.sendMessage(slot.sourceTabId,{
      action:'ctbJobSlotNotice',requestId:slot.requestId,
      documentId:slot.snapshot.documentId,waiting
    });
  } catch {}
}

async function ctbRunAutoReturnWhenJobSlotReady(request,operation) {
  const sourceKey = normalizeTabSourceUrl(
    request.sourceRequest?.sourceAiUrl
  ) || String(request.sourceRequest?.sourceAiTabId || request.senderTabId);

  if (ctbJobSlotPendingSources.has(sourceKey)) {
    return {ok:false,error:'동일 GPT 대화의 전송 요청이 대기 중'};
  }
  ctbJobSlotPendingSources.add(sourceKey);

  const deadline = Date.now()+CTB_JOB_SLOT_WAIT_MS;
  const prepared = ctbPrepareJobSlot(request).catch(() => null);
  let slot = null;
  let notified = false;
  let lastGate = '';

  const pending = ctbJobSlotTail.then(async function() {
    slot = await prepared;
    if (!slot) return {ok:false,error:'전송 원본 또는 Telegram 채팅 미확인'};
    const observed = new Set();

    ctbTraceBackground('slot_enter',{
      sourceTabId:slot.sourceTabId,
      telegramTabId:slot.telegramTabId,
      stage:ctbReadRunStage(slot.snapshot.text),
      kind:slot.kind
    });

    while (Date.now() < deadline) {
      const result = await ctbQueueReturnMutation(async function() {
        if (Date.now() >= deadline) {
          return {ok:false,error:'Job 등록 대기 시간 초과'};
        }
        const gateRoutes = await ctbReadReturnRoutes();
        const gate = ctbJobSlotGate(
          gateRoutes,slot,observed
        );

        if (lastGate !== gate.state) {
          lastGate = gate.state;
          ctbTraceBackground('slot_decision',{
            sourceTabId:slot.sourceTabId,
            telegramTabId:slot.telegramTabId,
            stage:ctbReadRunStage(slot.snapshot.text),
            decision:gate.state,
            related:gateRoutes.filter(route=>
              route.telegramTabId === slot.telegramTabId &&
              (!route.telegramChatKey ||
                route.telegramChatKey === slot.chatKey)
            ).slice(-20).map(ctbTraceRoute)
          });
        }
        if (gate.state === 'blocked') return {ok:false,error:gate.reason};
        if (gate.state === 'waiting') {
          for (const token of gate.tokens) observed.add(token);
          return {jobSlotWaiting:true};
        }
        if (!await ctbValidateJobSlot(slot)) {
          return {ok:false,error:'대기 중 원본 답변 또는 채팅 변경'};
        }
        if (Date.now() >= deadline) {
          return {ok:false,error:'Job 등록 대기 시간 초과'};
        }
        ctbTraceBackground('slot_release',{
          sourceTabId:slot.sourceTabId,
          telegramTabId:slot.telegramTabId,
          stage:ctbReadRunStage(slot.snapshot.text)
        });

        return operation(slot);
      });

      if (!result?.jobSlotWaiting) return result;
      if (!notified) {
        notified = true;
        await ctbNotifyJobSlot(slot,true);
      }
      await new Promise(resolve => setTimeout(resolve,CTB_JOB_SLOT_POLL_MS));
    }
    return {ok:false,error:'Job 등록 대기 시간 초과'};
  });

  ctbJobSlotTail = pending.catch(() => {});
  try {
    return await pending;
  } finally {
    ctbJobSlotPendingSources.delete(sourceKey);
    if (slot && notified) await ctbNotifyJobSlot(slot,false);
  }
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

function ctbUnlinkedJobRoute(route) {
  return !route.jobId &&
    [
      'sending',
      'awaiting_job',
      'ambiguous',
      'cancelled'
    ].includes(route.status);
}

function ctbSameJobChannel(a,b) {
  return (
    a.telegramTabId === b.telegramTabId &&
    !!a.telegramChatKey &&
    a.telegramChatKey === b.telegramChatKey
  );
}

function ctbReconcileCancelledJobs(existing,newRoute) {
  const result = existing.map(item => ({...item}));

  const tokens = new Set(
    newRoute.legacyStageTokens || []
  );

  const hints = newRoute.legacyJobHints || {};

  const candidates = result.filter(item =>
    item.routingVersion === CTB_RETURN_VERSION &&
    item.status === 'cancelled' &&
    !item.jobId &&
    tokens.has(item.token) &&
    ctbSameJobChannel(item,newRoute)
  ).sort((a,b) =>
    Number(a.createdAt || 0) -
    Number(b.createdAt || 0)
  );

  for (const item of candidates) {
    const hint = hints[item.token];

    if (
      !hint ||
      !/^J\d{4,}-\d{6}-\d{2,}$/
        .test(hint.jobId || '')
    ) continue;

    const anchor =
      ctbValidateTelegramRecoveryAnchor(
        hint.recoveryAnchor
      );

    if (
      !anchor ||
      anchor.chatKey !== item.telegramChatKey ||
      !Number.isSafeInteger(hint.outgoingOrder) ||
      hint.outgoingOrder <= 0 ||
      anchor.order <= hint.outgoingOrder
    ) continue;

    if (
      result.some(other =>
        other.token !== item.token &&
        other.jobId === hint.jobId
      ) ||
      candidates.some(other =>
        other.token !== item.token &&
        hints[other.token]?.jobId === hint.jobId
      )
    ) continue;

    const sourceStage = hint.sourceStage || '';
    const expected = item.runStage || sourceStage;
    const received = hint.jobStage || '';

    if (
      item.runStage &&
      sourceStage &&
      item.runStage !== sourceStage
    ) continue;

    if (received && expected !== received) continue;

    const olderUnresolved = result.some(other =>
      other.token !== item.token &&
      ctbUnlinkedJobRoute(other) &&
      other.telegramTabId === item.telegramTabId &&
      (
        !other.telegramChatKey ||
        other.telegramChatKey === item.telegramChatKey
      ) &&
      Number(other.createdAt || 0) <=
        Number(item.createdAt || 0) &&
      (
        !expected ||
        !other.runStage ||
        other.runStage === expected
      )
    );

    if (olderUnresolved) continue;

    item.jobId = hint.jobId;
    item.runStage = expected;
    item.jobRecoveryAnchor = anchor;
    item.cancelledJobReconciled = true;
  }

  return result;
}

function ctbJobLinkBlockReason(
  route,routes,jobId,stage,proofVerified = false
) {
  const others = routes.filter(item =>
    item.token !== route.token &&
    item.telegramTabId === route.telegramTabId &&
    (
      !item.telegramChatKey ||
      !route.telegramChatKey ||
      item.telegramChatKey === route.telegramChatKey
    )
  );

  if (others.some(item =>
    item.jobId === jobId
  )) return 'duplicate_job';

  if (
    route.runStage &&
    route.runStage !== stage
  ) return 'stage_mismatch';

  const unresolved =
    others.filter(ctbUnlinkedJobRoute).filter(item =>
      !(proofVerified &&
        item.status === 'cancelled' &&
        item.phase === 'panel_error_acknowledged' &&
        Number(item.updatedAt || 0) <=
          Number(route.createdAt || 0))
    );

  if (!unresolved.length) return '';

  if (
    !route.runStage ||
    !stage
  ) return 'missing_stage';

  if (unresolved.some(item =>
    !item.runStage
  )) return 'legacy_stage_unknown';

  if (unresolved.some(item =>
    item.runStage === stage
  )) return 'same_stage_pending';

  return '';
}

function ctbJobLinkAllowed(
  route,routes,jobId,stage
) {
  return !ctbJobLinkBlockReason(
    route,routes,jobId,stage
  );
}

function ctbReturnConversationUrl(value) {
  try {
    const url = new URL(value);

    if (
      url.protocol !== 'https:' ||
      !['chatgpt.com', 'chat.openai.com'].includes(url.hostname)
    ) {
      return '';
    }

    const path = url.pathname.replace(/\/$/, '');

    if (!/(?:^|\/)c\/[a-zA-Z0-9-]+$/.test(path)) {
      return '';
    }

    return url.origin + path;
  } catch {
    return '';
  }
}

async function ctbReadReturnRoutes() {
  const data = await chrome.storage.local.get(CTB_RETURN_KEY);

  const routes = Array.isArray(data[CTB_RETURN_KEY])
    ? data[CTB_RETURN_KEY]
    : [];

  return routes.filter(function(route) {
    return (
      route?.routingVersion === CTB_RETURN_VERSION &&
      typeof route.token === 'string' &&
      !!route.token
    );
  });
}

async function ctbReadReturnRoute(token) {
  const routes = await ctbReadReturnRoutes();

  if (token) {
    return routes.find(function(route) {
      return route.token === token;
    }) || null;
  }

  return routes.sort(function(a, b) {
    return Number(b.createdAt || 0) -
      Number(a.createdAt || 0);
  })[0] || null;
}

async function ctbWriteReturnRoute(route) {
  if (
    !route ||
    route.routingVersion !== CTB_RETURN_VERSION ||
    !route.token
  ) {
    throw new Error('자동회신 작업 저장 정보가 올바르지 않습니다.');
  }

  const data = await chrome.storage.local.get(CTB_RETURN_KEY);

  const existing = Array.isArray(data[CTB_RETURN_KEY])
    ? data[CTB_RETURN_KEY]
    : [];

  const newSending =
    route.status === 'sending' &&
    !existing.some(item => item.token === route.token);

  const supersedes = new Set(
    newSending ? route.supersedes || [] : []
  );

  const reconciledExisting = newSending
    ? ctbReconcileCancelledJobs(existing,route)
    : existing;

  const retained = reconciledExisting
    .filter(item =>
      item.routingVersion !== CTB_RETURN_VERSION ||
      item.token !== route.token
    )
    .map(item => {
      if (
        !newSending ||
        item.routingVersion !== CTB_RETURN_VERSION
      ) return item;

      const hint = route.legacyStageHints?.[item.token];

      const enriched =
        !item.runStage &&
        route.legacyStageTokens?.includes(item.token) &&
        /^\d+(?:-\d+){1,2}$/.test(hint || '')
          ? {...item, runStage: hint}
          : item;

      if (
        supersedes.has(item.token) &&
        item.sourceConversationUrl ===
          route.sourceConversationUrl
      ) {
        return {
          ...enriched,
          status: 'cancelled',
          phase: 'latest_run_replaced',
          error: '',
          diagnostic: '',
          completedAt: Date.now(),
          updatedAt: Number(route.updatedAt) - 1
        };
      }

      return enriched;
    });

  await chrome.storage.local.set({
    [CTB_RETURN_KEY]: [...retained, route]
  });

  const prior = existing.find(item=>item.token === route.token);

  if (!prior ||
      prior.status !== route.status ||
      prior.phase !== route.phase ||
      prior.jobId !== route.jobId) {
    ctbTraceBackground('route_transition',{
      previous:ctbTraceRoute(prior),
      current:ctbTraceRoute(route),
      superseded:retained.filter(item=>
        supersedes.has(item.token)
      ).map(ctbTraceRoute)
    });
  }

  await ctbSyncReturnWatchAlarm(route);
}

async function ctbSyncReturnWatchAlarm() {
  if (!chrome.alarms) return;

  const routes = await ctbReadReturnRoutes();

  const active = routes.some(function(route) {
    if (ctbGptRecoveryPaused(route)) return false;
    return CTB_AUTO_RETURN_WATCH_STATUSES.has(
      route.status
    );
  });

  if (active) {
    const existing = await chrome.alarms.get(
      CTB_AUTO_RETURN_WATCH_ALARM
    );

    if (!existing) {
      chrome.alarms.create(
        CTB_AUTO_RETURN_WATCH_ALARM,
        {periodInMinutes: 0.5}
      );
    }

    return;
  }

  await chrome.alarms.clear(
    CTB_AUTO_RETURN_WATCH_ALARM
  );
}

function ctbGptRecoveryMisses(route,result) {
  const previous=Number(route.gptRecoveryMisses)||0;
  if (result?.ok===true) return 0;
  if (
    result?.error!=='gpt_recovery_anchor_unconfirmed' ||
    result.countable!==true
  ) return previous;
  return Math.min(10,previous+1);
}

function ctbGptRecoveryPaused(route) {
  return route?.status==='awaiting_gpt' &&
    route.phase==='waiting_gpt_response' &&
    Number(route.gptRecoveryMisses)>=10;
}
async function ctbTryRestoreGptChain(route) {
  if (
    route?.status !== 'awaiting_gpt' ||
    route.phase !== 'waiting_gpt_response' ||
    route.chainEnabled !== true ||
    !route.recoveryUserKey
  ) {
    return false;
  }

  try {
    const tab = await chrome.tabs.get(
      route.sourceTabId
    );

    if (
      !tab ||
      tab.discarded === true ||
      ctbReturnConversationUrl(tab.url) !==
        route.sourceConversationUrl
    ) {
      return false;
    }

    const result = await chrome.tabs.sendMessage(
      tab.id,
      {
        action: 'ctbRestoreGptChain',
        route: {
          routeId: route.routeId,
          token: route.token,
          status: route.status,
          phase: route.phase,
          chainEnabled: route.chainEnabled,
          sourceConversationUrl:
            route.sourceConversationUrl,
          gptProof:route.gptProof || null,
          recoveryUserKey: route.recoveryUserKey
        }
      }
    );

    const misses=ctbGptRecoveryMisses(route,result);
    if (misses!==(Number(route.gptRecoveryMisses)||0)) {
      const current=await ctbReadReturnRoute(route.token);
      if (
        current?.status==='awaiting_gpt' &&
        current.phase==='waiting_gpt_response' &&
        current.routeId===route.routeId
      ) {
        await ctbChangeReturnRoute(route.token,
['awaiting_gpt'],{gptRecoveryMisses:misses});
        if (misses===10 || misses===0)
          ctbTraceBackground('gpt_recovery_state',{
            sourceTabId:route.sourceTabId,misses
          });
      }
    }
    return result?.ok === true;
  } catch (error) {
    return false;
  }
}

function ctbCanRestoreTelegramRoute(route) {
  return (
    route?.status === 'awaiting_result' &&
    !!ctbValidateTelegramRecoveryAnchor(
      route.jobRecoveryAnchor
    ) &&
    route.jobRecoveryAnchor.chatKey ===
      route.telegramChatKey &&
    /^J\d{4,}-\d{6}-\d{2,}$/.test(route.jobId || '')
  );
}

const CTB_UNCERTAIN_SEND_WAIT_MS = 300000;
const ctbTelegramWatchHistory = new Map();

function ctbTraceTelegramWatch(route,tab,result) {
  const h = result?.health || {};
  const now = Date.now();
  const state = {
    ok:result?.ok === true,
    reason:result?.ok ? '' :
      (/^[a-z0-9_]+$/.test(result?.error || '')
        ? result.error : 'watch_error'),
    hidden:h.hidden ?? null,
    visibility:h.visibility || '',
    focused:h.focused ?? null,
    readyState:h.readyState || '',
    rootConnected:h.rootConnected ?? null,
    observerConnected:h.observerConnected ?? null,
    hasBubbles:Number(h.bubbleCount || 0) > 0,
    documentId:h.documentId || '',
    tabActive:tab?.active ?? null,
    tabDiscarded:tab?.discarded ?? null,
    tabStatus:tab?.status || ''
  };

  const signature = JSON.stringify(state);
  const previous = ctbTelegramWatchHistory.get(route.token);
  const gapMs = previous ? now-previous.at : 0;

  if (
    !previous ||
    previous.signature !== signature ||
    gapMs > 75000
  ) {
    ctbTraceBackground('telegram_watch_health',{
      stage:ctbTraceRoute(route).stage,
      jobId:ctbTraceRoute(route).jobId,
      telegramTabId:route.telegramTabId,
      gapMs,
      bubbleCount:h.bubbleCount ?? null,
      composerCount:h.composerCount ?? null,
      lastOrder:h.lastOrder ?? null,
      ...state
    });
  }

  ctbTelegramWatchHistory.set(route.token,{
    at:now,signature
  });

  if (ctbTelegramWatchHistory.size > 100) {
    ctbTelegramWatchHistory.delete(
      ctbTelegramWatchHistory.keys().next().value
    );
  }
}

async function ctbHandleReturnWatchAlarm(
  onlyToken = ''
) {
  const allRoutes = await ctbReadReturnRoutes();

  const routes = allRoutes.filter(function(route) {
    return (
      CTB_AUTO_RETURN_WATCH_STATUSES.has(
        route.status
      ) &&
      (!onlyToken || route.token === onlyToken)
    );
  });

  if (!routes.length) {
    await ctbSyncReturnWatchAlarm();
    return;
  }

  for (const route of routes) {
    if (
      route.status === 'awaiting_job' &&
      route.uncertainSendAt &&
      Date.now()-route.uncertainSendAt >= CTB_UNCERTAIN_SEND_WAIT_MS
    ) {
      await ctbChangeReturnRoute(
        route.token,['awaiting_job'],{
          status:'ambiguous',
          phase:'telegram_send_unconfirmed',
          error:'Telegram Job 등록 대기 시간 초과',
          uncertainSendProof:null
        }
      );
      continue;
    }

    if (route.status === 'awaiting_gpt') {
      if (!ctbGptRecoveryPaused(route))
        await ctbTryRestoreGptChain(route);
      continue;
    }

    let tab = null;

    try {
      tab = await chrome.tabs.get(
        route.telegramTabId
      );
    } catch {}

    if (
      !tab ||
      tab.discarded === true ||
      !isTelegramDestinationUrl(tab.url)
    ) {
      ctbTraceTelegramWatch(route,tab,{
        ok:false,error:'telegram_tab_unavailable'
      });
      await ctbChangeReturnRoute(
        route.token,
        [route.status],
        {
          phase: 'telegram_watch_failed',
          diagnostic: 'telegram_tab_unavailable',
          diagnosticAt: Date.now()
        }
      );
      continue;
    }

    try {
      const result = await chrome.tabs.sendMessage(
        tab.id,
        {
          action: 'ctbAutoReturnWatch',
          token: route.token,
          chatKey:route.telegramChatKey || '',
          recoveryRoute:
            ctbCanRestoreTelegramRoute(route)
              ? {
                  token: route.token,
                  status: route.status,
                  jobId: route.jobId,
                  jobRecoveryAnchor: route.jobRecoveryAnchor
                }
              : null
        }
      );

      ctbTraceTelegramWatch(route,tab,result);

      if (
        route.status === 'awaiting_job' &&
        result?.ok !== true &&
        result?.error === 'telegram_probe_not_armed'
      ) {
        const related = (await ctbReadReturnRoutes())
          .filter(item =>
            item.telegramTabId === route.telegramTabId &&
            [
              'sending',
              'awaiting_job',
              'awaiting_result',
              'collecting_result',
              'delivering'
            ].includes(item.status)
          );

        if (
          related.length === 1 &&
          related[0].token === route.token
        ) {
          try {
            await chrome.tabs.sendMessage(
              tab.id,
              {
                action: 'ctbRestorePendingTelegramJob',
                token: route.token
              },
              {frameId: 0}
            );
          } catch {}
        }
      }

      await ctbChangeReturnRoute(
        route.token,
        [route.status],
        {
          phase: result?.ok
            ? 'telegram_watch_ok'
            : 'telegram_watch_failed',
          diagnostic: result?.ok
            ? ''
            : (
              result?.error ||
              'telegram_watch_unconfirmed'
            ),
          diagnosticAt: Date.now(),
          lastHealthyAt: result?.ok
            ? Date.now()
            : Number(route.lastHealthyAt || 0),
          telegramDocumentHidden:
            result?.documentHidden === true,
          telegramVisibilityState:
            String(result?.visibilityState || '')
        }
      );

      console.info('[CTB auto return watch]', {
        phase: result?.ok
          ? 'telegram_watch_ok'
          : 'telegram_watch_failed',
        jobId: route.jobId || '',
        candidateCount:
          Number(result?.candidateCount || 0),
        documentHidden:
          result?.documentHidden === true,
        visibilityState:
          String(result?.visibilityState || ''),
        status: route.status
      });
    } catch (error) {
      ctbTraceTelegramWatch(route,tab,{
        ok:false,error:'watch_message_failed'
      });
      await ctbChangeReturnRoute(
        route.token,
        [route.status],
        {
          phase: 'telegram_watch_failed',
          diagnostic:
            error?.message ||
            'telegram_watch_failed',
          diagnosticAt: Date.now()
        }
      );
    }
  }
  if (!onlyToken) {
    await ctbMaybeRefreshTelegram();
  }
}

async function ctbChangeReturnRoute(token, allowedStatuses, patch) {
  const current = await ctbReadReturnRoute(token);

  if (
    !current ||
    current.token !== token ||
    !allowedStatuses.includes(current.status)
  ) {
    return null;
  }

  const updated = {
    ...current,
    ...patch,
    updatedAt: Date.now()
  };

  await ctbWriteReturnRoute(updated);

  return updated;
}

function ctbValidTelegramSender(sender, route, token) {
  return !!(
    sender?.tab &&
    sender.tab.id === route?.telegramTabId &&
    isTelegramDestinationUrl(sender.tab.url) &&
    token &&
    token === route?.token
  );
}

function ctbValidateTelegramRecoveryAnchor(anchor) {
  if (
    !anchor ||
    typeof anchor.chatKey !== 'string' ||
    !anchor.chatKey ||
    anchor.chatKey.length > 1024 ||
    typeof anchor.key !== 'string' ||
    !Number.isSafeInteger(anchor.order) ||
    anchor.order <= 0
  ) {
    return null;
  }

  const match = anchor.key.match(
    /^in:(?:data-mid|data-message-id|data-msg-id|data-id):(\d+)$/
  );

  if (!match || Number(match[1]) !== anchor.order) {
    return null;
  }

  return {
    chatKey: anchor.chatKey,
    key: anchor.key,
    order: anchor.order
  };
}

function ctbUncertainJobProofMatches(route,message,proof) {
  const anchor = ctbValidateTelegramRecoveryAnchor(
    message.recoveryAnchor
  );

  const confirmed = ctbValidateTelegramRecoveryAnchor(
    proof?.recoveryAnchor
  );

  return !!(
    anchor &&
    confirmed &&
    route.telegramChatKey === anchor.chatKey &&
    confirmed.chatKey === anchor.chatKey &&
    confirmed.key === anchor.key &&
    confirmed.order === anchor.order &&
    proof.jobId === message.jobId &&
    proof.jobStage === (message.runStage || '') &&
    (!route.runStage ||
      proof.sourceStage === route.runStage) &&
    (!proof.jobStage ||
      !proof.sourceStage ||
      proof.sourceStage === proof.jobStage) &&
    Number.isSafeInteger(proof.outgoingOrder) &&
    proof.outgoingOrder > 0 &&
    proof.outgoingOrder < anchor.order
  );
}

async function ctbHandleReturnJob(message, sender) {
  const route = await ctbReadReturnRoute(message.token);

  if (
    !ctbValidTelegramSender(sender, route, message.token) ||
    !/^J\d{4,}-\d{6}-\d{2,}$/.test(message.jobId || '')
  ) {
    return { ok: false, error: '예약 검증 실패' };
  }

  if (
    route.status === 'awaiting_result' &&
    route.jobId === message.jobId
  ) {
    return { ok: true };
  }

  const routes = await ctbReadReturnRoutes();

  const proofVerified =
    ctbUncertainJobProofMatches(
      route,message,message.sendProof
    ) ||
    ctbUncertainJobProofMatches(
      route,message,route.uncertainSendProof
    );

  const receivedStage = message.runStage || '';

  ctbTraceBackground('job_link_request',{
    route:ctbTraceRoute(route),
    receivedStage:/^[0-9]+(?:-[0-9]+){1,2}$/.test(receivedStage)
      ? receivedStage : '',
    incomingJobId:message.jobId,
    senderTabId:sender?.tab?.id,
    proofVerified,
    proofPresent:!!message.sendProof,
    uncertain:!!route.uncertainSendAt
  });

  if (
    !['sending','awaiting_job'].includes(route.status)
  ) return {
    ok:false,ignored:true,reason:'route_inactive'
  };

  if (
    route.uncertainSendAt &&
    Date.now()-route.uncertainSendAt >= CTB_UNCERTAIN_SEND_WAIT_MS
  ) {
    await ctbChangeReturnRoute(
      route.token,['awaiting_job'],{
        status:'ambiguous',
        phase:'telegram_send_unconfirmed',
        error:'Telegram Job 등록 대기 시간 초과',
        uncertainSendProof:null
      }
    );

    return {ok:false,error:'Job 연결 대기 시간 초과'};
  }

  if (
    (!receivedStage || route.uncertainSendAt) &&
    !proofVerified
  ) return {
    ok:false,ignored:true,reason:'send_proof_pending'
  };

  const effectiveStage = receivedStage ||
    (proofVerified ? route.runStage || '' : '');

  const blockReason = ctbJobLinkBlockReason(
    route,routes,message.jobId,effectiveStage,
    proofVerified
  );

  ctbTraceBackground('job_link_decision',{
    route:ctbTraceRoute(route),
    incomingJobId:message.jobId,
    reason:blockReason || 'accepted'
  });

  if (blockReason) return {
    ok:false,ignored:true,reason:blockReason,error:''
  };

  const updated = await ctbChangeReturnRoute(
    message.token,
    ['sending', 'awaiting_job'],
      {
        status: 'awaiting_result',
        jobId: message.jobId,
        uncertainSendAt:0,
        uncertainSendProof:null,
        error:'',
        phase: 'waiting_begin_or_ready',
        jobRecoveryAnchor:
          ctbValidateTelegramRecoveryAnchor(
            message.recoveryAnchor
          )
    }
  );

  return {
    ok: !!updated,
    error: updated ? '' : 'Job 연결 상태 불일치'
  };
}

async function ctbHandleReturnReady(message, sender) {
  if (ctbReturnDeliveryBusy) {
    return { ok: false, error: '전달 처리 중' };
  }

  const route = await ctbReadReturnRoute(message.token);

  if (
    !ctbValidTelegramSender(sender, route, message.token) ||
    route.status !== 'awaiting_result' ||
    route.jobId !== message.jobId ||
    !/^R[1-9]\d*$/.test(message.sequence || '')
  ) {
    return { ok: false, error: 'Job 또는 종료 신호 불일치' };
  }

  const candidateCount = Number(message.candidateCount);
  const textValid =
    typeof message.text === 'string' &&
    !!message.text.trim() &&
    message.text.length <= 250000;
  const legacyValid =
    route.boundedOnly !== true &&
    message.beginSeen !== true &&
    candidateCount === 1 &&
    message.readyJobId === route.jobId;
  const boundedValid =
    message.beginSeen === true &&
    message.beginJobId === route.jobId &&
    message.readyJobId === route.jobId &&
    message.beginSequence === message.sequence &&
    /^R[1-9]\d*$/.test(message.beginSequence || '') &&
    Number.isSafeInteger(candidateCount) &&
    candidateCount >= 1 &&
    candidateCount <= 200;

  ctbTraceBackground('report_validation', {
    route: ctbTraceRoute(route),
    candidateCount: Number.isSafeInteger(candidateCount) ? candidateCount : null,
    chars: typeof message.text === 'string' ? message.text.length : 0,
    beginSeen: message.beginSeen === true,
    accepted: textValid && (legacyValid || boundedValid),
  });

  if (!textValid || (!legacyValid && !boundedValid)) {
    await ctbChangeReturnRoute(
      route.token,
      ['awaiting_result'],
      {
        status: 'ambiguous',
        error: '완료보고 경계 또는 후보 검증 실패',
        phase: 'report_merge_failed'
      }
    );

    return {
      ok: false,
      error: '완료보고 검증 실패 · 수동 전달 필요'
    };
  }

  ctbReturnDeliveryBusy = true;

  try {
    const claimed = await ctbChangeReturnRoute(
      route.token,
      ['awaiting_result'],
      {
        status: 'delivering',
        sequence: message.sequence,
        claimedAt: Date.now(),
        phase: 'gpt_target_connecting'
      }
    );

    if (!claimed) {
      return { ok: false, error: '전달 예약 선점 실패' };
    }

    const target = await chrome.tabs.get(route.sourceTabId);

    if (
      !target ||
      ctbReturnConversationUrl(target.url) !==
        route.sourceConversationUrl
    ) {
      throw new Error('원본 ChatGPT 대화 탭이 변경됨');
    }

    const deliveryMessage = {
      action:'ctbAutoReturnDeliver',
      conversationUrl:route.sourceConversationUrl,
      text:message.text,
      chainEnabled:route.chainEnabled === true,
      chainRouteId:route.routeId,
      chainToken:route.token
    };

    let result = await chrome.tabs.sendMessage(
      target.id,
      deliveryMessage
    );

    if (
      result?.ok === false &&
      result?.sent === false &&
      result?.sendAttempted === false &&
      result?.pasted === false &&
      result?.phase === 'gpt_input_failed' &&
      result?.readinessState === 'missing' &&
      typeof result?.retryAnchor?.key === 'string' &&
      result.retryAnchor.key.length > 0 &&
      result.retryAnchor.key.length <= 256 &&
      Number.isSafeInteger(result.retryAnchor.count)
    ) {
      const current = await chrome.tabs.get(
        target.id
      ).catch(() => null);

      if (
        current &&
        !current.active &&
        ctbReturnConversationUrl(current.url) ===
          route.sourceConversationUrl
      ) {
        const activated = await chrome.tabs.update(
          target.id,
          {active:true}
        ).catch(() => null);

        if (
          activated?.id === target.id &&
          ctbReturnConversationUrl(activated.url) ===
            route.sourceConversationUrl
        ) {
          result = await chrome.tabs.sendMessage(
            target.id,
            {
              ...deliveryMessage,
              retryAnchor:result.retryAnchor
            }
          );
        }
      }
    }

    const sent = result?.ok === true && result?.sent === true;
    ctbTraceBackground('report_gpt_delivery', {
      route: ctbTraceRoute(route),
      sent,
      attempted: result?.sendAttempted === true,
      uncertain: result?.uncertain === true,
    });

    await ctbChangeReturnRoute(
      route.token,
      ['delivering'],
      {
        status: sent
          ? 'awaiting_gpt'
          : (
              result?.uncertain === true ||
              result?.sendAttempted === true
            )
            ? 'ambiguous'
            : 'delivery_failed',
        error: sent ? '' : (result?.error || 'ChatGPT 전송 미확인'),
        phase: sent
          ? 'waiting_gpt_response'
          : (result?.phase || 'gpt_send_failed'),
        gptDocumentHidden:
          result?.documentHidden === true,
        gptVisibilityState:
          String(result?.visibilityState || ''),
        recoveryUserKey:
          sent &&
          typeof result?.recoveryUserKey === 'string' &&
          result.recoveryUserKey.length <= 256
            ? result.recoveryUserKey
            : '',
        gptProof:sent ? {
          aliases:Array.isArray(result?.gptProof?.aliases)
            ? result.gptProof.aliases.filter(x =>
                typeof x === 'string' &&
                x.length > 0 && x.length <= 256
              ).slice(0,8) : [],
          digest:
  result?.gptProof?.digest == null
    ? ''
    : result.gptProof.digest === ''
      ? ''
      : (
        typeof result.gptProof.digest==='string' &&
        /^[a-f0-9]{64}$/.test(result.gptProof.digest)
      )
        ? result.gptProof.digest
        : 'invalid'
        } : null,
        gptRecoveryMisses:0,
        completedAt: Date.now()
      }
    );

    return {
      ok: sent,
      error: sent ? '' : (result?.error || 'ChatGPT 전송 미확인')
    };
  } catch (error) {
    try {
      await ctbChangeReturnRoute(
        route.token,
        ['delivering'],
        {
          status: 'ambiguous',
          error: error?.message || '전달 상태 확인 실패',
          phase: 'gpt_target_failed'
        }
      );
    } catch {}

    return {
      ok: false,
      error: error?.message || '자동전달 실패'
    };
  } finally {
    ctbReturnDeliveryBusy = false;
  }
}

function ctbPanelLatestRoutes(
  routes,tabId,url,chatKey
) {
  const gptUrl = ctbReturnConversationUrl(url);

  const related = routes.filter(route =>
    gptUrl
      ? route.sourceTabId === tabId &&
        route.sourceConversationUrl === gptUrl
      : isTelegramDestinationUrl(url) &&
        !!chatKey &&
        route.telegramTabId === tabId &&
        route.telegramChatKey === chatKey
  ).sort((a,b) =>
    Number(b.createdAt || 0) -
    Number(a.createdAt || 0)
  );

  const seen = new Set();

  return related.filter(route => {
    const key = route.sourceConversationUrl;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function ctbPanelErrorCanAcknowledge(route) {
  return !!route && (
    route.status === 'ambiguous' ||
    route.status === 'delivery_failed' ||
    (route.status === 'awaiting_gpt' &&
     route.phase === 'chain_dispatch_failed')
  );
}

async function ctbRecoverPanelAutomation(
  message,sender
) {
  const tabId = sender?.tab?.id;
  const url = sender?.tab?.url || '';

  if (
    !Number.isInteger(tabId) ||
    sender.frameId !== 0 ||
    (
      !ctbReturnConversationUrl(url) &&
      !isTelegramDestinationUrl(url)
    )
  ) return {ok:false,state:'invalid'};

  const related = ctbPanelLatestRoutes(
    await ctbReadReturnRoutes(),
    tabId,url,message.chatKey || ''
  );

  if (!related.length) {
    return {ok:true,state:'idle'};
  }

  let recovered = 0;
  let waiting = 0;
  let issues = 0;

  for (const route of related) {
    if (ctbPanelErrorCanAcknowledge(route)) {
      issues++;
      continue;
    }

    if (route.status === 'awaiting_gpt') {
      try {
        const tab = await chrome.tabs.get(
          route.sourceTabId
        );

        if (
          tab.discarded ||
          tab.status !== 'complete' ||
          ctbReturnConversationUrl(tab.url) !==
            route.sourceConversationUrl
        ) {
          waiting++;
          continue;
        }

        await injectBridgeContentIntoTab(tab.id);

        if (await ctbTryRestoreGptChain(route)) {
          recovered++;
        } else {
          waiting++;
        }
      } catch {
        waiting++;
      }

      continue;
    }

    if (
      ['awaiting_job','awaiting_result']
        .includes(route.status)
    ) {
      try {
        const tab = await chrome.tabs.get(
          route.telegramTabId
        );

        if (
          tab.discarded ||
          tab.status !== 'complete' ||
          !isTelegramDestinationUrl(tab.url)
        ) {
          waiting++;
          continue;
        }

        await injectBridgeContentIntoTab(tab.id);

        await ctbHandleReturnWatchAlarm(
          route.token
        );

        const current = await ctbReadReturnRoute(
          route.token
        );

        if (current?.phase === 'telegram_watch_ok') {
          recovered++;
        } else {
          waiting++;
        }
      } catch {
        waiting++;
      }

      continue;
    }

    if (
      ['sending','delivering','chain_dispatching']
        .includes(route.status)
    ) {
      waiting++;
    }
  }

  const errors = related.filter(
    ctbPanelErrorCanAcknowledge
  );
  const route = errors.length === 1
    ? errors[0] : related[0];

  return {
    ok:true,
    state:issues
      ? 'review'
      : waiting
        ? 'waiting'
        : recovered
          ? 'recovered'
          : 'idle',

    acknowledge:errors.length === 1,

    routeId:route.routeId,
    updatedAt:route.updatedAt
  };
}

async function ctbAcknowledgePanelError(
  message,sender
) {
  const url = sender?.tab?.url || '';

  if (
    sender.frameId !== 0 ||
    (!ctbReturnConversationUrl(url) &&
     !isTelegramDestinationUrl(url))
  ) return {ok:false};

  const routes = ctbPanelLatestRoutes(
    await ctbReadReturnRoutes(),
    sender.tab.id,url,message.chatKey || ''
  );

  const route = routes.find(item =>
    item.routeId === message.routeId
  );

  if (
    !route ||
route.updatedAt !== message.updatedAt ||
    !ctbPanelErrorCanAcknowledge(route)
  ) return {ok:false};

  const updated = await ctbChangeReturnRoute(
    route.token,
    [route.status],
    {
      status:'cancelled',
      phase:'panel_error_acknowledged',
      uncertainSendAt:0,
      uncertainSendProof:null,
      error:'',
      diagnostic:'',
      completedAt:Date.now()
    }
  );

  return {ok:!!updated};
}

async function ctbReconcileTelegramCancelled(message,sender) {
  if (
    !sender?.tab ||
    !isTelegramDestinationUrl(sender.tab.url) ||
    typeof message.chatKey !== 'string' ||
    !message.chatKey ||
    !Array.isArray(message.cancelled)
  ) return {ok:false};

  const routes = await ctbReadReturnRoutes();

  for (const entry of message.cancelled) {
    if (!/^J\d{4,}-\d{6}-\d{2,}$/.test(
      entry?.jobId || ''
    )) continue;

    const anchor = ctbValidateTelegramRecoveryAnchor({
      chatKey:message.chatKey,
      key:entry.key,
      order:entry.order
    });

    if (!anchor) continue;

    const matches = routes.filter(route =>
      route.telegramTabId === sender.tab.id &&
      route.telegramChatKey === message.chatKey &&
      route.jobId === entry.jobId &&
      route.status === 'awaiting_result' &&
      route.jobRecoveryAnchor?.chatKey ===
        message.chatKey &&
      Number.isSafeInteger(
        route.jobRecoveryAnchor?.order
      ) &&
      entry.order > route.jobRecoveryAnchor.order
    );

    if (matches.length !== 1) continue;

    await ctbChangeReturnRoute(
      matches[0].token,
      ['awaiting_result'],
      {
        status:'cancelled',
        phase:'cancelled_by_telegram',
        error:'',
        diagnostic:'',
        completedAt:Date.now()
      }
    );
  }

  return {ok:true};
}

async function ctbHandleReturnCancel(message, sender) {
  const routes = await ctbReadReturnRoutes();

  const route = routes.find(function(item) {
    return (
      item.routeId === message.routeId &&
      item.sourceTabId === sender?.tab?.id &&
      item.sourceConversationUrl ===
        ctbReturnConversationUrl(sender?.tab?.url)
    );
  }) || null;
  let senderIsChatgpt = false;

  try {
    const senderUrl = new URL(sender?.tab?.url || '');

    senderIsChatgpt = !!(
      sender?.tab &&
      Number.isInteger(sender.tab.id) &&
      senderUrl.protocol === 'https:' &&
      ['chatgpt.com', 'chat.openai.com'].includes(
        senderUrl.hostname
      )
    );
  } catch {}

  if (
    !route ||
    !senderIsChatgpt ||
    message.routeId !== route.routeId ||
    route.routingVersion !== CTB_RETURN_VERSION ||
    route.autoReturn !== true
  ) {
    return { ok: false, error: '자동회신 예약 검증 실패' };
  }

  const updated = await ctbChangeReturnRoute(
    route.token,
    [
      'sending',
      'awaiting_job',
      'awaiting_result',
      'awaiting_gpt'
    ],
    {
      status: 'cancelled',
      phase: 'cancelled_by_user',
      error: '',
      completedAt: Date.now()
    }
  );

  return {
    ok: !!updated,
    status: updated?.status || route.status || '',
    error: updated
      ? ''
      : '이미 전달이 시작되었거나 취소할 수 없습니다.'
  };
}

async function ctbGetAutoReturnCancelState(sender) {
  const routes = await ctbReadReturnRoutes();

  const route = routes
    .filter(function(item) {
      return (
        item.sourceTabId === sender?.tab?.id &&
        item.sourceConversationUrl ===
          ctbReturnConversationUrl(sender?.tab?.url)
      );
    })
    .sort(function(a, b) {
      return Number(b.createdAt || 0) -
        Number(a.createdAt || 0);
    })[0] || null;
  let senderIsChatgpt = false;

  try {
    const senderUrl = new URL(sender?.tab?.url || '');

    senderIsChatgpt = !!(
      sender?.tab &&
      Number.isInteger(sender.tab.id) &&
      senderUrl.protocol === 'https:' &&
      ['chatgpt.com', 'chat.openai.com'].includes(
        senderUrl.hostname
      )
    );
  } catch {}

  const routeMatches = !!(
    route &&
    senderIsChatgpt &&
    route.routingVersion === CTB_RETURN_VERSION &&
    route.autoReturn === true
  );
  const canCancel = !!(
    routeMatches &&
    [
      'sending',
      'awaiting_job',
      'awaiting_result',
      'awaiting_gpt'
    ].includes(route.status)
  );

  return {
    ok: true,
    canCancel: canCancel,
    routeId: canCancel ? route.routeId : '',
    status: routeMatches ? String(route.status || '') : '',
    updatedAt: routeMatches
      ? Number(route.updatedAt || 0)
      : 0
  };
}

function ctbValidChainSender(sender, route) {
  return !!(
    sender?.tab &&
    sender.tab.id === route?.sourceTabId &&
    ctbReturnConversationUrl(sender.tab.url) ===
      route?.sourceConversationUrl
  );
}

async function ctbHandleAutoChainStop(message, sender) {
  const route = await ctbReadReturnRoute(message.token);
  const allowedReasons = new Set([
    'gpt_response_not_instruction',
    'gpt_response_timeout',
    'gpt_conversation_changed',
    'gpt_user_message_intervened'
  ]);
  const phase = allowedReasons.has(message.reason)
    ? message.reason
    : 'gpt_response_not_instruction';

  if (
    !route ||
    route.routingVersion !== CTB_RETURN_VERSION ||
    route.chainEnabled !== true ||
    route.routeId !== message.routeId ||
    route.token !== message.token ||
    route.status !== 'awaiting_gpt' ||
    !ctbValidChainSender(sender, route)
  ) {
    return { ok: false, error: '연속 작업 종료 검증 실패' };
  }

  const updated = await ctbChangeReturnRoute(
    route.token,
    ['awaiting_gpt'],
    {
      status: 'chain_stopped',
      phase: phase,
      error: '',
      completedAt: Date.now()
    }
  );

  return {
    ok: !!updated,
    status: updated?.status || route.status
  };
}

async function ctbHandleAutoChainNext(message, sender, jobSlot = null) {
  const route = await ctbReadReturnRoute(message.token);

  if (
    !route ||
    route.routingVersion !== CTB_RETURN_VERSION ||
    route.chainEnabled !== true ||
    route.routeId !== message.routeId ||
    route.token !== message.token ||
    route.status !== 'awaiting_gpt' ||
    !ctbValidChainSender(sender, route)
  ) {
    return { ok: false, error: '연속 작업 전송 검증 실패' };
  }

  const claimed = await ctbChangeReturnRoute(
    route.token,
    ['awaiting_gpt'],
    {
      status: 'chain_dispatching',
      phase: 'chain_dispatching',
      error: ''
    }
  );

  if (!claimed) {
    return { ok: false, error: '다음 작업 전송 선점 실패' };
  }

  let result;

  try {
    result = await handleAiToTelegram(
      route.sourceTabId,
      true,
      {
        sourceAiTabId: route.sourceTabId,
        sourceAiUrl: route.sourceConversationUrl,
        sourceAiTitle: ''
      },
      true,
      'chain',
      true,
      {
        routeId: route.routeId,
        token: route.token,
        recoveryUserKey:route.recoveryUserKey,
        gptProof:route.gptProof ?? null,
        chainCycle: route.chainCycle
      },
      jobSlot
    );
  } catch (error) {
    result = {
      ok: false,
      error: error?.message || '다음 작업 전송 실패'
    };
  }

  if (result?.ok !== true) {
    await ctbChangeReturnRoute(
      route.token,
      ['chain_dispatching'],
      {
        status: 'awaiting_gpt',
        phase: 'chain_dispatch_failed',
        error: result?.error || '다음 작업 전송 실패',
        updatedAt: Date.now()
      }
    );
  }

  return result;
}

ctbSyncReturnWatchAlarm().catch(function() {});

function ctbStrictDomFallbackAllowed(error) {
  const nativeCodes = new Set([
    'CODE_BLOCK_NOT_FOUND',
    'COPY_BUTTON_NOT_FOUND',
    'CODE_COPY_TARGET_NOT_STABLE',
    'COPY_API_UNSUPPORTED',
    'COPY_TEXT_EMPTY',
    'COPY_TIMEOUT',
    'COPY_TEXT_UNVERIFIED'
  ]);

  const clipboardCodes = new Set([
    'CLIPBOARD_READ_DENIED',
    'CLIPBOARD_READ_UNAVAILABLE',
    'CLIPBOARD_READ_TIMEOUT',
    'CLIPBOARD_READ_NO_RESULT',
    'CLIPBOARD_READ_EXCEPTION',
    'CLIPBOARD_EMPTY'
  ]);

  return (
    nativeCodes.has(error?.ctbNativeCopy?.errorCode) ||
    clipboardCodes.has(error?.ctbClipboardCode)
  );
}

async function ctbReadStrictDomFallback(
  sourceAiTab,
  expectedText,
  initialResponse,
  error
) {
  if (
    !ctbStrictDomFallbackAllowed(error) ||
    !expectedText ||
    initialResponse?.strictRunValid !== true
  ) {
    return '';
  }

  const initial = initialResponse.strictDomFallbackText;

  if (
    typeof initial !== 'string' ||
    !ctbChainValidateRunText(initial) ||
    ctbChainNormalizeRunText(initial) !== expectedText
  ) {
    return '';
  }

  try {
    const expectedUrl =
      normalizeTabSourceUrl(sourceAiTab.url);

    const before =
      await chrome.tabs.get(sourceAiTab.id);

    if (
      !expectedUrl ||
      getAiSourceSite(before?.url) !== 'chatgpt' ||
      normalizeTabSourceUrl(before.url) !== expectedUrl
    ) {
      return '';
    }

    // 자동 재주입이나 다른 탭 탐색 없이 원본 탭 재검증.
    const fresh = await chrome.tabs.sendMessage(
      sourceAiTab.id,
      {
        action: 'getResponse',
        strictRun: true,
        initialUserKey:
          sourceAiTab.initialUserKey || ''
      }
    );

    const after =
      await chrome.tabs.get(sourceAiTab.id);

    if (
      getAiSourceSite(after?.url) !== 'chatgpt' ||
      normalizeTabSourceUrl(after.url) !== expectedUrl ||
      fresh?.sourceSite !== 'chatgpt' ||
      normalizeTabSourceUrl(fresh.sourceUrl) !== expectedUrl ||
      fresh.strictRunValid !== true ||
      ctbChainNormalizeRunText(fresh.text) !== expectedText ||
      fresh.strictDomFallbackText !== initial
    ) {
      return '';
    }

    console.info('[CTB strict DOM fallback]', {
      verified: true,
      length: initial.length
    });

    return initial;
  } catch (error) {
    return '';
  }
}

function ctbCanRetryStrictNativeCopy(error) {
  const nativeCodes = new Set([
    'CODE_BLOCK_NOT_FOUND',
    'COPY_BUTTON_NOT_FOUND',
    'CODE_COPY_TARGET_NOT_STABLE',
    'COPY_TIMEOUT',
    'COPY_TEXT_EMPTY'
  ]);

  const clipboardCodes = new Set([
    'CLIPBOARD_READ_TIMEOUT',
    'CLIPBOARD_EMPTY'
  ]);

  return (
    nativeCodes.has(error?.ctbNativeCopy?.errorCode) ||
    clipboardCodes.has(error?.ctbClipboardCode)
  );
}

async function ctbReadStrictRetrySource(
  sourceAiTab,
  expectedText
) {
  const expectedUrl =
    normalizeTabSourceUrl(sourceAiTab?.url);

  if (
    !expectedUrl ||
    !ctbChainValidateRunText(expectedText)
  ) {
    return false;
  }

  try {
    const before =
      await chrome.tabs.get(sourceAiTab.id);

    if (
      getAiSourceSite(before?.url) !== 'chatgpt' ||
      normalizeTabSourceUrl(before.url) !== expectedUrl
    ) {
      return false;
    }

    const response =
      await chrome.tabs.sendMessage(
        sourceAiTab.id,
        {
          action: 'getResponse',
          strictRun: true,
          initialUserKey:
            sourceAiTab.initialUserKey || ''
        }
      );

    const after =
      await chrome.tabs.get(sourceAiTab.id);

    return (
      getAiSourceSite(after?.url) === 'chatgpt' &&
      normalizeTabSourceUrl(after.url) === expectedUrl &&
      response?.sourceSite === 'chatgpt' &&
      normalizeTabSourceUrl(response.sourceUrl) === expectedUrl &&
      response.strictRunValid === true &&
      ctbChainNormalizeRunText(response.text) === expectedText
    );
  } catch (error) {
    return false;
  }
}

async function ctbRetryStrictNativeCopy(
  sourceAiTab,
  expectedText,
  copyTrigger,
  timing,
  error
) {
  if (!ctbCanRetryStrictNativeCopy(error)) {
    return '';
  }

  await new Promise(resolve => setTimeout(resolve, 500));

  if (
    !await ctbReadStrictRetrySource(
      sourceAiTab,
      expectedText
    )
  ) {
    return '';
  }

  try {
    // 전송이 아닌 원문 복사만 추가 1회 수행한다.
    const copied =
      await ctbCaptureChatgptCodeWithFallback(
        sourceAiTab,
        copyTrigger,
        timing,
        expectedText
      );

    if (
      !ctbChainValidateRunText(copied) ||
      ctbChainNormalizeRunText(copied) !== expectedText
    ) {
      return '';
    }

    if (
      !await ctbReadStrictRetrySource(
        sourceAiTab,
        expectedText
      )
    ) {
      return '';
    }

    console.info('[CTB strict copy retry]', {
      verified: true,
      length: copied.length
    });

    return copied;
  } catch (error) {
    return '';
  }
}

const CTB_INITIAL_AUTO_KEY_BG =
  'bridge_initial_auto_run_v1';

function ctbInitialConversationSettingsKey(value) {
  const url = ctbReturnConversationUrl(value);
  const match = url.match(/(?:^|\/)c\/([a-zA-Z0-9-]+)$/);
  return match ? 'bridge_gpt_conversation_settings_' + match[1] : null;
}

async function ctbHandleInitialAutoRun(message, sender, jobSlot = null) {
  const tab = sender?.tab;
  const url = ctbReturnConversationUrl(tab?.url);

  if (
    !Number.isInteger(tab?.id) ||
    !url ||
    url !== message.conversationUrl ||
    typeof message.userKey !== 'string' ||
    !message.userKey ||
    message.userKey.length > 256 ||
    !ctbChainValidateRunText(message.expectedText)
  ) {
    return {
      ok: false,
      error: '신규 실행 지침 출처 검증 실패'
    };
  }

  const settingsKey = ctbInitialConversationSettingsKey(url);

  const stored = await chrome.storage.local.get([
    CTB_INITIAL_AUTO_KEY_BG,
    settingsKey
  ]);

  const config = stored[CTB_INITIAL_AUTO_KEY_BG];
  const settings = stored[settingsKey];

  if (
    config?.enabled !== true ||
    !config.epoch ||
    config.epoch !== message.epoch ||
    settings?.autoSend !== true ||
    settings?.autoReturn !== true
  ) {
    return {
      ok: false,
      error: '자동전송 설정이 변경되었습니다.'
    };
  }

  return handleAiToTelegram(
    tab.id,
    true,
    {
      sourceAiTabId: tab.id,
      sourceAiUrl: url,
      sourceAiTitle: '',
      initialUserKey: message.userKey,
      initialExpectedText:
        ctbChainNormalizeRunText(message.expectedText),
      initialEpoch: config.epoch
    },
    settings.autoReturn === true,
    'initial_auto',
    true,
    null,
    jobSlot
  );
}

// AI → Telegram
let ctbBridgeTransferDepth = 0;
let ctbRefreshInProgress = false;
let ctbTelegramRefreshTask = null;

async function ctbWithTransferGuard(operation) {
  if (ctbTelegramRefreshTask) {
    await ctbTelegramRefreshTask.catch(() => {});
  }

  if (ctbRefreshInProgress) {
    return {
      ok: false,
      error: 'GPT 새로고침 중입니다. 완료 후 다시 전송해주세요.'
    };
  }

  ctbBridgeTransferDepth++;

  try {
    return await operation();
  } finally {
    ctbBridgeTransferDepth--;
  }
}

const CTB_GPT_REFRESH_KEY_BG =
  'bridge_gpt_auto_refresh_v1';

let ctbTelegramRefreshLastBlock = '';

function ctbTraceTelegramRefreshBlock(reason, tabId = 0) {
  const key = String(tabId) + ':' + reason;
  if (ctbTelegramRefreshLastBlock === key) return;

  ctbTelegramRefreshLastBlock = key;
  ctbTraceBackground('telegram_refresh_blocked', {
    reason,
    telegramTabId:tabId
  });
}

async function ctbMaybeRefreshTelegram() {
  if (
    ctbTelegramRefreshTask ||
    ctbRefreshInProgress ||
    ctbBridgeTransferDepth > 0 ||
    ctbReturnDeliveryBusy ||
    ctbChatgptCodeCaptureBusy
  ) {
    ctbTraceTelegramRefreshBlock('bridge_busy');
    return;
  }

  ctbRefreshInProgress = true;
  const task = (async () => {
    const data = await chrome.storage.local.get(
      CTB_GPT_REFRESH_KEY_BG
    );
    const config = data[CTB_GPT_REFRESH_KEY_BG];
    if (config?.enabled !== true || !config.epoch) return;

    const routes = await ctbReadReturnRoutes();
    const waiting = routes.filter(
      route => route.status === 'awaiting_result' ||
        (route.status === 'awaiting_job' &&
         route.uncertainSendAt > 0)
    );
    const tabIds = [...new Set(
      waiting.map(route => route.telegramTabId)
    )];

    for (const tabId of tabIds) {
      if (!Number.isInteger(tabId)) continue;

      const latest = await ctbReadReturnRoutes();
      const related = latest.filter(
        route => route.telegramTabId === tabId
      );

      const pendingJobs = related.filter(route =>
        route.status === 'awaiting_job' &&
        route.uncertainSendAt > 0
      );

      const jobOnly = pendingJobs.length === 1 &&
        !related.some(route =>
          route.status === 'awaiting_result'
        );

      if (related.some(route =>
        !(jobOnly && route.token === pendingJobs[0].token) &&
        [
          'sending', 'awaiting_job', 'collecting_result',
          'delivering', 'chain_dispatching', 'ambiguous',
          'delivery_failed'
        ].includes(route.status)
      )) {
        ctbTraceTelegramRefreshBlock('route_busy', tabId);
        continue;
      }

      const pending = jobOnly ? pendingJobs : related.filter(
        route => route.status === 'awaiting_result'
      );
      if (
        !pending.length ||
        (!jobOnly && !pending.every(ctbCanRestoreTelegramRoute))
      ) {
        ctbTraceTelegramRefreshBlock(
          'route_not_recoverable', tabId
        );
        continue;
      }

      const chatKey = pending[0].telegramChatKey;
      if (
        !chatKey ||
        !pending.every(route =>
          route.telegramChatKey === chatKey
        )
      ) {
        ctbTraceTelegramRefreshBlock('chat_mismatch', tabId);
        continue;
      }

      try {
        const tab = await chrome.tabs.get(tabId);
        if (
          tab.discarded ||
          tab.status !== 'complete' ||
          !isTelegramDestinationUrl(tab.url) ||
          ctbReturnDeliveryBusy ||
          ctbBridgeTransferDepth > 0
        ) {
          ctbTraceTelegramRefreshBlock(
            'tab_unavailable_or_busy', tabId
          );
          continue;
        }

        const result = await chrome.tabs.sendMessage(
          tabId,
          {
            action:'ctbCommitTelegramRefresh',
            config,
            chatKey,
            routes:pending.map(route => ({
              token:route.token,
              jobId:route.jobId,
              status:route.status,
              runStage:route.runStage,
              uncertainSendAt:route.uncertainSendAt || 0,
              jobRecoveryAnchor:route.jobRecoveryAnchor
            }))
          },
          {frameId:0}
        );
        if (result?.ok !== true) {
          if (result?.reason !== 'not_due') {
            ctbTraceTelegramRefreshBlock(
              result?.reason || 'content_rejected', tabId
            );
          }
          continue;
        }

        ctbTelegramRefreshLastBlock = '';

        const deadline = Date.now() + 20000;
        while (Date.now() < deadline) {
          await new Promise(resolve =>
            setTimeout(resolve, 500)
          );

          try {
            const check = await chrome.tabs.get(tabId);
            if (!isTelegramDestinationUrl(check.url)) break;
            if (check.status !== 'complete') continue;

            const ready = await chrome.tabs.sendMessage(
              tabId,
              {action:'ctbTelegramRefreshProbe'},
              {frameId:0}
            );
            if (
              ready?.ok === true &&
              ready.chatKey === chatKey &&
              ready.documentId !== result.documentId
            ) break;
          } catch {}
        }
      } catch {
        ctbTraceTelegramRefreshBlock(
          'reload_or_message_error', tabId
        );
      }
    }
  })();

  ctbTelegramRefreshTask = task;
  try {
    await task;
  } finally {
    ctbTelegramRefreshTask = null;
    ctbRefreshInProgress = false;
  }
}

function ctbGetRefreshRoutePermission(routes, tabId, url) {
  const related = routes.filter(route =>
    route.sourceTabId === tabId ||
    route.sourceConversationUrl === url
  );

  if (related.some(route =>
    ['sending','delivering','chain_dispatching']
      .includes(route.status)
  )) {
    return {ok:false};
  }

  const waiting = related.filter(route =>
    route.status === 'awaiting_gpt'
  );

  if (waiting.length > 1) {
    return {ok:false};
  }

  const chain = waiting[0];

  if (
    chain &&
    (
      ctbGptRecoveryPaused(chain) ||
      chain.sourceTabId !== tabId ||
      chain.sourceConversationUrl !== url ||
      chain.phase !== 'waiting_gpt_response' ||
      !chain.recoveryUserKey
    )
  ) {
    return {ok:false};
  }

  return {
    ok:true,
    chainToken: chain?.token || ''
  };
}

async function ctbWaitRefreshedGptDocument(
  tabId, url, oldDocumentId
) {
  const deadline = Date.now() + 20000;

  while (Date.now() < deadline) {
    try {
      const tab = await chrome.tabs.get(tabId);

      if (
        ctbReturnConversationUrl(tab.url) !== url
      ) {
        return false;
      }

      if (tab.status === 'complete') {
        const probe = await chrome.tabs.sendMessage(
          tabId,
          {action:'ctbGptRefreshProbe'},
          {frameId:0}
        );

        if (
          probe?.ok === true &&
          probe.conversationUrl === url &&
          probe.documentId &&
          probe.documentId !== oldDocumentId
        ) {
          return true;
        }
      }
    } catch {}

    await new Promise(resolve =>
      setTimeout(resolve,500)
    );
  }

  return false;
}

async function ctbHandleGptRefresh(message,sender) {
  const tabId = sender?.tab?.id;
  const url = ctbReturnConversationUrl(
    sender?.tab?.url
  );

  if (
    !Number.isInteger(tabId) ||
    sender.frameId !== 0 ||
    !url ||
    url !== message.conversationUrl ||
    typeof message.documentId !== 'string' ||
    !message.documentId ||
    message.documentId.length > 64 ||
    ctbRefreshInProgress ||
    ctbBridgeTransferDepth > 0 ||
    ctbReturnDeliveryBusy ||
    ctbChatgptCodeCaptureBusy
  ) {
    return {ok:false};
  }

  ctbRefreshInProgress = true;

  try {
    const data = await chrome.storage.local.get(
      CTB_GPT_REFRESH_KEY_BG
    );

    const config = data[CTB_GPT_REFRESH_KEY_BG];

    if (
      config?.enabled !== true ||
      config.epoch !== message.epoch
    ) {
      return {ok:false};
    }

    const tab = await chrome.tabs.get(tabId);

    if (
      tab.discarded ||
      tab.status !== 'complete' ||
      ctbReturnConversationUrl(tab.url) !== url
    ) {
      return {ok:false};
    }

    const routes = await ctbReadReturnRoutes();

    const permission =
      ctbGetRefreshRoutePermission(
        routes,tabId,url
      );

    if (!permission.ok) return {ok:false};

    let result = null;

    try {
      result = await chrome.tabs.sendMessage(
        tabId,
        {
          action:'ctbCommitGptRefresh',
          epoch:config.epoch,
          documentId:message.documentId,
          conversationUrl:url,
          chainToken:permission.chainToken
        },
        {frameId:0}
      );

    } catch {
      // 새로고침으로 응답 채널이 끊겼을 수 있다.
      // 즉시 재호출하지 않고 새 문서 확인으로 진행.
    }

    if (result?.ok === false) {
      return {ok:false};
    }

    const ready = await ctbWaitRefreshedGptDocument(
      tabId,
      url,
      message.documentId
    );

    return {
      ok:ready,
      refreshed:ready
    };

  } finally {
    ctbRefreshInProgress = false;
  }
}

async function handleAiToTelegram(...args) {
  return ctbWithTransferGuard(
    () => handleAiToTelegramImpl(...args)
  );
}

async function ctbVerifyChainBeforeTransfer(
  sourceAiTab,chainContext,jobSlot,expectedText
) {
  if (!chainContext) return true;
  if (!chainContext.recoveryUserKey) return false;
  if (jobSlot?.kind!=='chain') return false;
  if (!jobSlot.snapshot) return false;
  if (sourceAiTab.id!==jobSlot.sourceTabId) return false;

  const url=ctbReturnConversationUrl(sourceAiTab.url);
  if (!url) return false;

  if (
    ctbChainNormalizeRunText(jobSlot.snapshot.text)!==
    expectedText
  ) return false;

  try {
    const result=await chrome.tabs.sendMessage(
      sourceAiTab.id,{
        action:'ctbFinalChainVerification',
        recoveryUserKey:chainContext.recoveryUserKey,
        gptProof:chainContext.gptProof ?? null,
        conversationUrl:url,
        snapshot:jobSlot.snapshot
      },{frameId:0}
    );

    return result?.ok===true;
  } catch {
    return false;
  }
}
async function handleAiToTelegramImpl(
  senderTabId,
  autoSend,
  sourceRequest,
  autoReturn,
  copyTrigger,
  strictRun,
  chainContext,
  jobSlot = null
) {
  const transferStartedAt = ctbTransferNow();
  const transferTiming = {
    trigger:
      copyTrigger === 'queued'
        ? 'queued'
        : 'manual',
    clipboardBeforeMs: 0,
    copyTargetReadyMs: 0,
    nativeCaptureMs: 0,
    clipboardAfterMs: 0,
    sourceVerificationMs: 0,
    telegramTransferMs: 0,
    totalTransferMs: 0
  };
  let transferTimingLogged = false;
  const logTransferTiming = function(result) {
    if (transferTimingLogged) return;

    transferTimingLogged = true;
    transferTiming.totalTransferMs =
      ctbTransferNow() - transferStartedAt;

    console.info('[CTB transfer timing]', {
      ...transferTiming,
      result: result
    });
  };

  let sourceAiTab =
    await resolveAiSourceTab(
      sourceRequest,
      senderTabId
    );

  if (!sourceAiTab) {
    return {
      ok: false,
      error:
        '선택한 AI 탭을 찾을 수 없습니다.'
    };
  }

  if (!isAiSourceUrl(sourceAiTab.url)) {
    return {
      ok: false,
      error:
        'AI 원본 탭이 올바르지 않습니다.'
    };
  }

  if (
    jobSlot &&
    (
      sourceAiTab.id !== jobSlot.sourceTabId ||
      normalizeTabSourceUrl(sourceAiTab.url) !== jobSlot.sourceUrl
    )
  ) {
    return {ok:false,error:'예약 전송 원본 탭 변경'};
  }

  if (sourceRequest?.initialUserKey) {
    if (
      strictRun !== true ||
      sourceAiTab.id !== senderTabId ||
      ctbReturnConversationUrl(sourceAiTab.url) !==
        sourceRequest.sourceAiUrl
    ) {
      return {
        ok: false,
        error: '자동 감지 원본 탭 변경'
      };
    }

    sourceAiTab = {
      ...sourceAiTab,
      initialUserKey: sourceRequest.initialUserKey
    };
  }

  const expectedSourceSite =
    getAiSourceSite(
      sourceAiTab.url
    );

  const streamRes =
    await sendToTab(
      sourceAiTab.id,
      {
        action: 'checkStreaming'
      }
    ).catch(function() {
      return null;
    });

  if (streamRes?.streaming) {
    return {
      ok: false,
      error:
        'AI가 아직 답변 중이에요.'
    };
  }

  let aiRes =
    await sendToTab(
      sourceAiTab.id,
      {
        action: 'getResponse',
        strictRun: strictRun === true,
        initialUserKey:
          sourceAiTab.initialUserKey || ''
      }
    );

  if (
    aiRes?.sourceSite !==
      expectedSourceSite ||
    !isAiSourceUrl(
      aiRes?.sourceUrl
    ) ||
    normalizeTabSourceUrl(
      aiRes.sourceUrl
    ) !==
      normalizeTabSourceUrl(
        sourceAiTab.url
      )
  ) {
    return {
      ok: false,
      error:
        'AI 원본 응답 출처를 확인할 수 없습니다.'
    };
  }

  if (
    strictRun === true &&
    (
      expectedSourceSite !== 'chatgpt' ||
      aiRes?.strictRunValid !== true ||
      !ctbChainValidateRunText(aiRes?.text)
    )
  ) {
    return {
      ok: false,
      error: '다음 GPT 답변이 실행 지침 형식이 아닙니다.'
    };
  }

  const strictExpectedText =
    strictRun === true
      ? ctbChainNormalizeRunText(aiRes.text)
      : '';

  if (
    jobSlot &&
    strictRun === true &&
    strictExpectedText !==
      ctbChainNormalizeRunText(jobSlot.snapshot.text)
  ) {
    return {ok:false,error:'예약한 실행 지침과 원문 불일치'};
  }

  if (
    sourceAiTab.initialUserKey &&
    strictExpectedText !== sourceRequest.initialExpectedText
  ) {
    return {
      ok: false,
      error: '자동 감지 이후 실행 지침 변경'
    };
  }

  if (
    expectedSourceSite === 'chatgpt' &&
    aiRes?.useNativeCodeCopy
  ) {
    try {
      aiRes = {
        ...aiRes,
        text:
          await ctbCaptureChatgptCodeWithFallback(
            sourceAiTab,
            copyTrigger,
            transferTiming,
            strictExpectedText
          )
      };
    } catch (e) {
      let verifiedFallback =
        strictRun === true
          ? await ctbReadStrictDomFallback(
              sourceAiTab,
              strictExpectedText,
              aiRes,
              e
            )
          : '';

      if (
        !verifiedFallback &&
        strictRun === true
      ) {
        verifiedFallback =
          await ctbRetryStrictNativeCopy(
            sourceAiTab,
            strictExpectedText,
            copyTrigger,
            transferTiming,
            e
          );
      }

      if (!verifiedFallback) {
        logTransferTiming('failure');

        return {
          ok: false,
          error:
            e?.message ||
            'ChatGPT 코드박스 복사에 실패했습니다.'
        };
      }

      aiRes = {
        ...aiRes,
        text: verifiedFallback
      };
    }
  }

  if (
    strictRun === true &&
    ctbChainNormalizeRunText(aiRes?.text) !==
      strictExpectedText
  ) {
    return {
      ok: false,
      error: '실행 지침 원문 검증에 실패했습니다.'
    };
  }

  if (!aiRes?.text) {
    return {
      ok: false,
      error:
        'AI 응답을 찾을 수 없어요.'
    };
  }

  const tgTab =
    await findTelegramTab();

  if (
    !tgTab ||
    !isTelegramDestinationUrl(
      tgTab.url
    )
  ) {
    logTransferTiming('failure');

    return {
      ok: false,
      error:
        'web.telegram.org 탭을 열고 봇 채팅방을 선택해주세요.'
    };
  }

  if (jobSlot && tgTab.id !== jobSlot.telegramTabId) {
    return {ok:false,error:'예약 전송 Telegram 탭 변경'};
  }

  let returnRoute = null;

  if (autoReturn === true) {
    const conversationUrl =
      ctbReturnConversationUrl(sourceAiTab.url);

    if (
      autoSend !== true ||
      expectedSourceSite !== 'chatgpt' ||
      !conversationUrl
    ) {
      return {
        ok: false,
        error: '자동회신은 원본 ChatGPT 대화와 Telegram 자동전송이 필요합니다.'
      };
    }

    const previousRoutes =
      await ctbReadReturnRoutes();

    const activeStatuses = [
      'sending',
      'awaiting_job',
      'awaiting_result',
      'delivering',
      'awaiting_gpt',
      'chain_dispatching'
    ];

    const supersedes = previousRoutes.filter(item =>
      item.sourceConversationUrl === conversationUrl &&
      activeStatuses.includes(item.status)
    ).map(item => item.token);

    const boundedOnly = previousRoutes.some(item =>
      item.telegramTabId === tgTab.id &&
      (
        activeStatuses.includes(item.status) ||
        ctbUnlinkedJobRoute(item)
      )
    );

    const legacyStageTokens = previousRoutes.filter(item =>
      item.telegramTabId === tgTab.id &&
      ctbUnlinkedJobRoute(item)
    ).map(item => item.token).slice(-50);

    returnRoute = {
      routingVersion: CTB_RETURN_VERSION,
      routeId: crypto.randomUUID(),
      token: crypto.randomUUID(),
      autoReturn: true,
      sourceTabId: sourceAiTab.id,
      sourceConversationUrl: conversationUrl,
      telegramTabId: tgTab.id,
      jobId: '',
      sequence: '',
      status: 'sending',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      error: '',
      runStage: ctbReadRunStage(aiRes.text),
      supersedes,
      boundedOnly,
      legacyStageTokens,
      chainEnabled: true,
      chainCycle:
        Number(chainContext?.chainCycle || 0) + 1
    };

  }

  let telegramStartedAt = 0;
  let dispatchKey = '';

  try {
    if (autoSend === true) {
      // 재주입이 필요한 경우 읽기 전용 요청에서 처리.
      // 실제 전송 이전에만 연결을 확인한다.
      const connection = await sendToTab(
        tgTab.id,
        {
          action: 'getTelegramRouteContext',
          legacyStageTokens:
            returnRoute?.legacyStageTokens || []
        }
      );

      if (!connection || typeof connection.chatKey !== 'string') {
        return {
          ok: false,
          error: 'Telegram 전송 준비 상태를 확인하지 못했습니다.'
        };
      }

      if (returnRoute) {
        returnRoute.telegramChatKey = connection.chatKey;

        returnRoute.legacyStageHints =
          connection.legacyStageHints || {};
        returnRoute.legacyJobHints =
          connection.legacyJobHints || {};
      }
    }

    if (sourceAiTab.initialUserKey) {
      const currentConfig =
        await chrome.storage.local.get([
          CTB_INITIAL_AUTO_KEY_BG,
          ctbInitialConversationSettingsKey(sourceAiTab.url)
        ]);

      const active =
        currentConfig[CTB_INITIAL_AUTO_KEY_BG];

      const settings = currentConfig[ctbInitialConversationSettingsKey(sourceAiTab.url)];

      if (
        active?.enabled !== true ||
        active.epoch !== sourceRequest.initialEpoch ||
        settings?.autoSend !== true ||
        settings?.autoReturn !== true ||
        !await ctbReadStrictRetrySource(
          sourceAiTab,
          strictExpectedText
        )
      ) {
        return {
          ok: false,
          error: '자동 감지 설정 또는 원문 변경'
        };
      }
    }

    if (jobSlot && !await ctbValidateJobSlot(jobSlot)) {
      return {ok:false,error:'전송 직전 원본 또는 목적지 변경'};
    }

    const claim = await ctbClaimRunDispatch(
      sourceAiTab,
      aiRes.text,
      autoSend,
      strictRun
    );

    if (!claim.ok) {
      return {
        ok: false,
        error: claim.error
      };
    }

    dispatchKey = claim.key;

    if (returnRoute) {
      await ctbWriteReturnRoute(returnRoute);
    }

    if (chainContext) {
      const verified=await ctbVerifyChainBeforeTransfer(
        sourceAiTab,
        chainContext,
        jobSlot,
        strictExpectedText
      );

      if (!verified) {
        const reason=
          'GPT 완료보고 또는 실행 지침 변경으로 전송 차단';

        if (returnRoute) {
          await ctbChangeReturnRoute(
            returnRoute.token,
['sending'],
            {
              status:'delivery_failed',
              phase:'chain_source_verification_failed',
              error:reason,
              completedAt:Date.now()
            }
          );
        }

        ctbTraceBackground('chain_final_verification_failed',{
          sourceTabId:sourceAiTab.id
        });

        logTransferTiming('failure');

        return {
          ok:false,
          sent:false,
          sendAttempted:false,
          error:reason
        };
      }
    }
    telegramStartedAt = ctbTransferNow();
    const result = await ctbSendTelegramTransfer(
      tgTab.id,
      {
        action: 'sendToTelegram',
        text: aiRes.text,
        autoSend: !!autoSend,
        ctbReturnToken: returnRoute?.token || '',
        runStage: returnRoute?.runStage || '',
        boundedOnly: returnRoute?.boundedOnly === true,
        supersedes: returnRoute?.supersedes || []
      }
    );

    transferTiming.telegramTransferMs =
      ctbTransferNow() - telegramStartedAt;

    if (returnRoute) {
      const retained =
        result?.jobWatchRetained === true &&
        result?.sendAttempted === true &&
        result?.uncertain === true;

      await ctbChangeReturnRoute(
        returnRoute.token,
        ['sending'],
        {
          ...(retained ? {
            phase:'telegram_send_waiting_job',
            uncertainSendAt:Date.now(),
            uncertainSendProof:result.sendProof || null
          } : {}),
          status:
            retained ||
            (result?.ok === true && result?.sent === true)
              ? 'awaiting_job'
              : 'ambiguous',
          error:
            result?.ok === true && result?.sent === true
              ? ''
              : (result?.error || 'Telegram 전송 확인 실패')
        }
      );
    }

    logTransferTiming(
      result?.ok === true
        ? 'success'
        : 'failure'
    );

    return result;
  } catch (error) {
    if (telegramStartedAt) {
      transferTiming.telegramTransferMs =
        ctbTransferNow() - telegramStartedAt;
    }

    logTransferTiming('failure');

    if (returnRoute) {
      try {
        await ctbChangeReturnRoute(
          returnRoute.token,
          ['sending'],
          {
            status: 'ambiguous',
            error: error?.message || 'Telegram 전송 상태 불명'
          }
        );
      } catch {}
    }

    throw error;
  } finally {
    ctbReleaseRunDispatch(dispatchKey);
  }
}
// Telegram → AI
async function findAiTab(aiTarget) {
  const patterns = { chatgpt: 'https://chatgpt.com/*', claude: 'https://claude.ai/*', gemini: 'https://gemini.google.com/*' };
  var key = typeof aiTarget === 'string' ? aiTarget : (aiTarget && aiTarget.site ? aiTarget.site : null);
  var pattern = key ? (patterns[key] || 'https://chatgpt.com/*') : 'https://chatgpt.com/*';
  return findTab(pattern);
}

async function handleTelegramToAi(...args) {
  return ctbWithTransferGuard(
    () => handleTelegramToAiImpl(...args)
  );
}

async function handleTelegramToAiImpl(senderTabId, autoSend, tgCopyMode, aiTarget, targetTabId) {
  const tgTab = await findTelegramTab();
  if (!tgTab) return { ok: false, error: 'web.telegram.org 탭을 열고 봇 채팅방을 선택해주세요.' };
  var aiTab = null;
  if (targetTabId) {
    try {
      const target = await chrome.tabs.get(targetTabId);
      if (target && isAiUrl(target.url)) aiTab = target;
    } catch(e) { aiTab = null; }
  }
  if (!aiTab && senderTabId) {
    try {
      const senderTab = await chrome.tabs.get(senderTabId);
      if (senderTab && isAiUrl(senderTab.url)) aiTab = senderTab;
    } catch(e) { aiTab = null; }
  }
  if (!aiTab) {
    aiTab = await findAiTab(aiTarget || 'chatgpt');
  }
  if (!aiTab) return { ok: false, error: 'AI 탭을 찾을 수 없습니다.' };

  const tgRes = await sendToTab(tgTab.id, { action: 'getTelegramMessage', tgCopyMode: tgCopyMode || 'all' });
  if (!tgRes?.text) return { ok: false, error: 'Telegram 메시지를 찾을 수 없어요.' };

  return sendToTab(aiTab.id, { action: 'pasteToAI', text: tgRes.text, autoSend });
}



// ────────────────────────────────────────
// DeepSeek API 잔액 모니터
// ────────────────────────────────────────
const DEEPSEEK_BALANCE_ENDPOINT = 'https://api.deepseek.com/user/balance';
const DEEPSEEK_BALANCE_ALARM = 'deepseek-balance-1m';
const DEEPSEEK_API_KEY_KEY = 'bridge_deepseek_api_key';
const DEEPSEEK_BALANCE_STATE_KEY = 'bridge_deepseek_balance_state';
const DEEPSEEK_USAGE_HISTORY_KEY = 'bridge_deepseek_usage_history';
const DEEPSEEK_USAGE_HISTORY_LIMIT = 50;

function bridgeStorageGet(keys) {
  return new Promise(resolve => chrome.storage.local.get(keys, resolve));
}

function bridgeStorageSet(values) {
  return new Promise(resolve => chrome.storage.local.set(values, resolve));
}

function pickDeepSeekBalanceInfo(balanceInfos) {
  if (!Array.isArray(balanceInfos) || !balanceInfos.length) return null;
  const usd = balanceInfos.find(function(info) {
    return info && info.currency === 'USD';
  });
  return usd || balanceInfos[0] || null;
}

function roundMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000000) / 1000000;
}

function createDeepSeekBalanceStatePatch(patch) {
  return Object.assign({
    configured: false,
    status: 'idle',
    currency: 'USD',
    amount: null,
    isAvailable: false,
    updatedAt: Date.now(),
    error: ''
  }, patch || {});
}

async function fetchDeepSeekBalance() {
  const store = await bridgeStorageGet([
    DEEPSEEK_API_KEY_KEY,
    DEEPSEEK_BALANCE_STATE_KEY,
    DEEPSEEK_USAGE_HISTORY_KEY
  ]);

  const apiKey = (store[DEEPSEEK_API_KEY_KEY] || '').trim();
  const previousState = store[DEEPSEEK_BALANCE_STATE_KEY] || null;
  const previousHistory = Array.isArray(store[DEEPSEEK_USAGE_HISTORY_KEY])
    ? store[DEEPSEEK_USAGE_HISTORY_KEY]
    : [];

  if (!apiKey) {
    const noKeyState = createDeepSeekBalanceStatePatch({
      configured: false,
      status: 'no_key',
      amount: null,
      error: 'API 키 없음'
    });

    await bridgeStorageSet({
      [DEEPSEEK_BALANCE_STATE_KEY]: noKeyState
    });

    return {
      ok: false,
      error: 'API 키 없음',
      state: noKeyState,
      history: previousHistory
    };
  }

  try {
    const response = await fetch(DEEPSEEK_BALANCE_ENDPOINT, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }

    const json = await response.json();
    const info = pickDeepSeekBalanceInfo(json.balance_infos);

    if (!info) {
      throw new Error('잔액 정보 없음');
    }

    const currency = info.currency || 'USD';
    const currentAmount = roundMoney(info.total_balance);
    const now = Date.now();

    const nextState = createDeepSeekBalanceStatePatch({
      configured: true,
      status: 'ok',
      currency: currency,
      amount: currentAmount,
      isAvailable: !!json.is_available,
      updatedAt: now,
      error: ''
    });

    let nextHistory = previousHistory.slice(0, DEEPSEEK_USAGE_HISTORY_LIMIT);

    if (
      previousState &&
      previousState.status === 'ok' &&
      previousState.currency === currency &&
      Number.isFinite(Number(previousState.amount)) &&
      Number(previousState.amount) > currentAmount
    ) {
      const usedAmount = roundMoney(Number(previousState.amount) - currentAmount);

      if (usedAmount > 0) {
        nextHistory = [{
          amount: usedAmount,
          currency: currency,
          timestamp: now,
          previousAmount: roundMoney(previousState.amount),
          currentAmount: currentAmount
        }].concat(nextHistory).slice(0, DEEPSEEK_USAGE_HISTORY_LIMIT);
      }
    }

    await bridgeStorageSet({
      [DEEPSEEK_BALANCE_STATE_KEY]: nextState,
      [DEEPSEEK_USAGE_HISTORY_KEY]: nextHistory
    });

    return {
      ok: true,
      state: nextState,
      history: nextHistory
    };
  } catch (e) {
    const errorState = createDeepSeekBalanceStatePatch({
      configured: true,
      status: 'error',
      currency: previousState && previousState.currency ? previousState.currency : 'USD',
      amount: previousState && Number.isFinite(Number(previousState.amount)) ? Number(previousState.amount) : null,
      isAvailable: previousState ? !!previousState.isAvailable : false,
      updatedAt: Date.now(),
      error: e && e.message ? e.message : String(e)
    });

    await bridgeStorageSet({
      [DEEPSEEK_BALANCE_STATE_KEY]: errorState
    });

    return {
      ok: false,
      error: errorState.error,
      state: errorState,
      history: previousHistory
    };
  }
}

function ensureDeepSeekBalanceAlarm() {
  if (!chrome.alarms || !chrome.alarms.create) return;

  chrome.alarms.create(DEEPSEEK_BALANCE_ALARM, {
    periodInMinutes: 1
  });
}

ensureDeepSeekBalanceAlarm();

if (chrome.runtime && chrome.runtime.onInstalled) {
  chrome.runtime.onInstalled.addListener(function() {
    ensureDeepSeekBalanceAlarm();
    fetchDeepSeekBalance().catch(function() {});
  });
}

if (chrome.runtime && chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(function() {
    ensureDeepSeekBalanceAlarm();
    fetchDeepSeekBalance().catch(function() {});
  });
}

if (chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener(function(alarm) {
    if (alarm && alarm.name === DEEPSEEK_BALANCE_ALARM) {
      fetchDeepSeekBalance().catch(function() {});
    }

    if (
      alarm &&
      alarm.name === CTB_AUTO_RETURN_WATCH_ALARM
    ) {
      ctbQueueReturnMutation(function() {
        return ctbHandleReturnWatchAlarm();
      }).catch(function() {});
    }
  });
}


// ────────────────────────────────────────
// 기존 탭 content.js 자동 주입
//────────────────────────────────────────
const BRIDGE_CONTENT_URL_PATTERNS = [
 'https://claude.ai/*',
 'https://chat.openai.com/*',
 'https://chatgpt.com/*',
 'https://gemini.google.com/*',
 'https://web.telegram.org/*'
];

let ctbTabListRefreshTimer = null;

function ctbScheduleTabListRefresh() {
  if (ctbTabListRefreshTimer !== null) {
    clearTimeout(ctbTabListRefreshTimer);
  }

  ctbTabListRefreshTimer = setTimeout(async function() {
    ctbTabListRefreshTimer = null;

    try {
      const tabs = await chrome.tabs.query({
        url: 'https://web.telegram.org/*'
      });

      await Promise.allSettled(
        tabs.filter(tab =>
          Number.isInteger(tab.id) &&
          tab.discarded !== true
        ).map(tab =>
          chrome.tabs.sendMessage(
            tab.id,
            {action: 'ctbAiTabListChanged'},
            {frameId: 0}
          )
        )
      );
    } catch {}
  }, 350);
}

function isBridgeContentUrl(url) {
 if (!url) return false;

 return url.indexOf('https://claude.ai/') === 0 ||
 url.indexOf('https://chat.openai.com/') === 0 ||
 url.indexOf('https://chatgpt.com/') === 0 ||
 url.indexOf('https://gemini.google.com/') === 0 ||
 url.indexOf('https://web.telegram.org/') === 0;
}

async function injectBridgeContentIntoTab(tabId) {
 if (!tabId || !chrome.scripting || !chrome.scripting.executeScript) return false;

 try {
 await chrome.scripting.executeScript({
 target: { tabId: tabId },
 files: ['content.js']
 });
 return true;
 } catch (e) {
 return false;
 }
}

async function injectBridgeContentIntoOpenTabs() {
 if (!chrome.tabs || !chrome.tabs.query) return;

 const tabs = await chrome.tabs.query({
 url: BRIDGE_CONTENT_URL_PATTERNS
 });

 await Promise.all((tabs || []).map(function(tab) {
 return injectBridgeContentIntoTab(tab.id);
 }));
}

function scheduleBridgeContentInjection() {
 setTimeout(function() {
 injectBridgeContentIntoOpenTabs().catch(function() {});
 }, 1200);
}

scheduleBridgeContentInjection();

if (chrome.runtime && chrome.runtime.onInstalled) {
 chrome.runtime.onInstalled.addListener(function() {
 scheduleBridgeContentInjection();
 });
}

if (chrome.runtime && chrome.runtime.onStartup) {
 chrome.runtime.onStartup.addListener(function() {
 scheduleBridgeContentInjection();
 });
}

if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener(
    function(tabId, changeInfo, tab) {
      if (!changeInfo || !tab) return;

      if (
        changeInfo.status === 'complete' &&
        isBridgeContentUrl(tab.url)
      ) {
        injectBridgeContentIntoTab(tabId)
          .catch(function() {});
      }

      if (
        typeof changeInfo.url === 'string' ||
        (
          isAiSourceUrl(tab.url) &&
          (
            changeInfo.status === 'complete' ||
            typeof changeInfo.title === 'string'
          )
        )
      ) {
        ctbScheduleTabListRefresh();
      }
    }
  );

  chrome.tabs.onCreated.addListener(function() {
    ctbScheduleTabListRefresh();
  });

  chrome.tabs.onRemoved.addListener(function() {
    ctbScheduleTabListRefresh();
  });

  chrome.tabs.onReplaced.addListener(function() {
    ctbScheduleTabListRefresh();
  });

  chrome.tabs.onActivated.addListener(
    async function(info) {
      try {
        const tab = await chrome.tabs.get(info.tabId);

        if (
          !isBridgeContentUrl(tab.url) ||
          tab.discarded === true ||
          tab.status !== 'complete'
        ) return;

        await injectBridgeContentIntoTab(tab.id);
        ctbScheduleTabListRefresh();
      } catch {}
    }
  );
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const aiTabId = sender.tab?.id;

  if (msg.action === 'ctbGetPanelTabId') {
    const id = sender.tab?.id;
    sendResponse({
      ok:Number.isInteger(id) && id > 0,
      senderTabId:id || 0
    });
    return false;
  }

  if (msg.action === 'getAiTabs') {
    var sId = sender.tab ? sender.tab.id : null;
    chrome.tabs.query({ url: ['https://chatgpt.com/*','https://chat.openai.com/*','https://claude.ai/*','https://gemini.google.com/*'] }, (tabs) => {
      var mapped = tabs.map(function(t){ return { id: t.id, title: t.title, url: t.url }; });
      mapped.sort(function(a,b){ if (a.id === sId) return -1; if (b.id === sId) return 1; return 0; });
      sendResponse({ tabs: mapped, senderTabId: sId });
    });
    return true;
  }

  if (msg.action === 'checkAiTabStreaming') {
    (async () => {
      const aiTab = await resolveAiSourceTab({
        sourceAiTabId: msg.sourceAiTabId,
        sourceAiUrl: msg.sourceAiUrl,
        sourceAiTitle: msg.sourceAiTitle
      }, sender.tab?.id);

      if (!aiTab) {
        sendResponse({
          ok: false,
          streaming: false,
          error: 'AI 탭을 찾을 수 없습니다.'
        });
        return;
      }

      const streamRes = await sendToTab(aiTab.id, { action: 'checkStreaming' }).catch(() => null);

      sendResponse({
        ok: true,
        streaming: !!streamRes?.streaming,
        tabId: aiTab.id,
        title: aiTab.title || '',
        url: aiTab.url || '',
        sourceSite: getAiSourceSite(aiTab.url)
      });
    })();

    return true;
  }

  if (msg.action === 'ctbInitialAutoRun') {
    ctbRunAutoReturnWhenJobSlotReady(
      {
        kind:'initial',
        senderTabId:sender.tab?.id,
        userKey:msg.userKey || '',
        sourceRequest:{
          sourceAiTabId:sender.tab?.id,
          sourceAiUrl:sender.tab?.url
        }
      },
      slot => ctbHandleInitialAutoRun(msg,sender,slot)
    )
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          error: error?.message || '자동전송 요청 실패'
        });
      });

    return true;
  }

  if (msg.action === 'ctbRequestGptRefresh') {
    ctbQueueReturnMutation(function() {
      return ctbHandleGptRefresh(msg,sender);
    })
      .then(sendResponse)
      .catch(function() {
        sendResponse({ok:false});
      });

    return true;
  }

  if (msg.action === 'ctbAutoReturnJob') {
    ctbQueueReturnMutation(function() {
      return ctbHandleReturnJob(msg, sender);
    })
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          error: error?.message || String(error)
        });
      });

    return true;
  }

  if (msg.action === 'ctbAutoReturnReady') {
    ctbQueueReturnMutation(function() {
      return ctbHandleReturnReady(msg, sender);
    })
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          error: error?.message || String(error)
        });
      });

    return true;
  }

  if (
    msg.action === 'ctbRecoverPanelAutomation' ||
    msg.action === 'ctbAcknowledgePanelError'
  ) {
    ctbQueueReturnMutation(() =>
      msg.action === 'ctbRecoverPanelAutomation'
        ? ctbRecoverPanelAutomation(msg,sender)
        : ctbAcknowledgePanelError(msg,sender)
    ).then(sendResponse).catch(() =>
      sendResponse({ok:false})
    );

    return true;
  }

  if (msg.action === 'telegramRouteReconcile') {
    ctbQueueReturnMutation(() =>
      ctbReconcileTelegramCancelled(msg,sender)
    ).then(sendResponse).catch(() =>
      sendResponse({ok:false})
    );

    return true;
  }

  if (msg.action === 'ctbAutoReturnCancel') {
    ctbQueueReturnMutation(function() {
      return ctbHandleReturnCancel(msg, sender);
    })
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          error: error?.message || String(error)
        });
      });

    return true;
  }

  if (msg.action === 'ctbAutoChainNext') {
    ctbRunAutoReturnWhenJobSlotReady(
      {
        kind:'chain',
        senderTabId:sender.tab?.id,
        sourceRequest:{
          sourceAiTabId:sender.tab?.id,
          sourceAiUrl:sender.tab?.url
        }
      },
      slot => ctbHandleAutoChainNext(msg,sender,slot)
    )
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          error: error?.message || String(error)
        });
      });

    return true;
  }

  if (msg.action === 'ctbAutoChainStop') {
    ctbQueueReturnMutation(function() {
      return ctbHandleAutoChainStop(msg, sender);
    })
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          error: error?.message || String(error)
        });
      });

    return true;
  }

  if (msg.action === 'ctbGetAutoReturnCancelState') {
    ctbGetAutoReturnCancelState(sender)
      .then(sendResponse)
      .catch(function(error) {
        sendResponse({
          ok: false,
          canCancel: false,
          routeId: '',
          status: '',
          error: error?.message || String(error)
        });
      });

    return true;
  }

  if (msg.action === 'aiToTelegram') {
    const sourceRequest = {
      sourceAiTabId:msg.sourceAiTabId,
      sourceAiUrl:msg.sourceAiUrl,
      sourceAiTitle:msg.sourceAiTitle
    };

    const performTransfer = function(slot = null) {
      return handleAiToTelegram(
        aiTabId,
        msg.autoSend,
        sourceRequest,
        msg.autoReturn,
        msg.copyTrigger,
        false,
        null,
        slot
      );
    };

    const transfer =
      msg.autoSend === true
        ? ctbRunAutoReturnWhenJobSlotReady(
            {
              kind:'manual',
              senderTabId:aiTabId,
              sourceRequest
            },
            performTransfer
          )
        : performTransfer();

    transfer
      .then(sendResponse)
      .catch(function(e) {
        sendResponse({
          ok: false,
          error:
            e?.message ||
            String(e)
        });
      });

    return true;
  }
  if (msg.action === 'telegramToAI') {
    handleTelegramToAi(aiTabId, msg.autoSend, msg.tgCopyMode, msg.aiTarget, msg.targetTabId)
      .then(sendResponse)
      .catch(e => sendResponse({ ok: false, error: e.message }));
    return true;
  }
});

// ────────────────────────────────────────
// AI 응답 완료 알림
// ────────────────────────────────────────
const BRIDGE_NOTIFY_POPUP_ENABLED_KEY_BG = 'bridge_notify_popup_enabled';
const BRIDGE_NOTIFY_ATTENTION_ENABLED_KEY_BG = 'bridge_notify_attention_enabled';
const BRIDGE_NOTIFICATION_PREFIX = 'bridge-complete-';

function getBridgeNotificationIconUrl() {
 try {
 const manifest = chrome.runtime.getManifest();
 const icons = manifest && manifest.icons ? manifest.icons : {};
 const iconPath = icons['128'] || icons['48'] || icons['32'] || icons['16'];

 if (iconPath) {
 return chrome.runtime.getURL(iconPath);
 }
 } catch (e) {}

 return chrome.runtime.getURL('bridge-notification-icon.png');
}

function getBridgeNotifySettings(callback) {
 chrome.storage.local.get({
 [BRIDGE_NOTIFY_POPUP_ENABLED_KEY_BG]: true,
 [BRIDGE_NOTIFY_ATTENTION_ENABLED_KEY_BG]: true
 }, (res) => {
 callback({
 popupEnabled: res[BRIDGE_NOTIFY_POPUP_ENABLED_KEY_BG] !== false,
 attentionEnabled: res[BRIDGE_NOTIFY_ATTENTION_ENABLED_KEY_BG] !== false
 });
 });
}

function drawBridgeNotificationAttention(tab) {
 if (!tab || !tab.windowId || !chrome.windows || !chrome.windows.update) return;

 try {
 chrome.windows.update(tab.windowId, { drawAttention: true }, () => {
 void chrome.runtime.lastError;
 });
 } catch (e) {}
}

function focusBridgeNotificationTab(notificationId) {
 if (!notificationId || notificationId.indexOf(BRIDGE_NOTIFICATION_PREFIX) !== 0) return;

 const rest = notificationId.slice(BRIDGE_NOTIFICATION_PREFIX.length);
 const tabIdText = rest.split('-')[0];
 const tabId = Number(tabIdText);

 if (!Number.isFinite(tabId) || !chrome.tabs || !chrome.tabs.get) return;

 chrome.tabs.get(tabId, (tab) => {
 if (chrome.runtime.lastError || !tab) return;

 if (chrome.windows && chrome.windows.update && tab.windowId) {
 chrome.windows.update(tab.windowId, { focused: true, drawAttention: false }, () => {
 void chrome.runtime.lastError;
 });
 }

 chrome.tabs.update(tabId, { active: true }, () => {
 void chrome.runtime.lastError;
 });
 });

 if (chrome.notifications && chrome.notifications.clear) {
 chrome.notifications.clear(notificationId, () => {
 void chrome.runtime.lastError;
 });
 }
}

function createBridgeNotification(tab, payload, sendResponse) {
 getBridgeNotifySettings((settings) => {
 if (settings.attentionEnabled) {
 drawBridgeNotificationAttention(tab);
 }

 if (!settings.popupEnabled) {
 sendResponse({ ok: true, popup: 'disabled', attention: settings.attentionEnabled });
 return;
 }

 if (!chrome.notifications || !chrome.notifications.create) {
 sendResponse({ ok: false, error: 'notifications_unavailable', attention: settings.attentionEnabled });
 return;
 }

 const tabId = tab && tab.id ? tab.id : 0;
 const type = payload && payload.type ? String(payload.type) : 'complete';
 const notificationId = BRIDGE_NOTIFICATION_PREFIX + tabId + '-' + type + '-' + Date.now();

 chrome.notifications.create(notificationId, {
 type: 'basic',
 iconUrl: getBridgeNotificationIconUrl(),
 title: payload && payload.title ? payload.title : '작업 완료',
 message: payload && payload.message ? payload.message : '새 작업 상태가 도착했습니다.',
 priority: 2
 }, () => {
 const err = chrome.runtime.lastError;
 if (err) {
 sendResponse({ ok: false, error: err.message, attention: settings.attentionEnabled });
 return;
 }

 sendResponse({ ok: true, notificationId, attention: settings.attentionEnabled });
 });
 });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
 if (!msg || msg.action !== 'bridgeNotifyComplete') return false;

 // Telegram은 자체 알림을 사용하고 확장프로그램 알림에서는 제외한다.
 if (msg.type !== 'ai') {
 sendResponse({ ok: true, ignored: 'non_ai_notification' });
 return false;
 }

 createBridgeNotification(sender && sender.tab ? sender.tab : null, msg, sendResponse);
 return true;
});

if (chrome.notifications && chrome.notifications.onClicked) {
 chrome.notifications.onClicked.addListener((notificationId) => {
 focusBridgeNotificationTab(notificationId);
 });
}
