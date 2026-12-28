(() => {
  const SESSION_KEY = "portfolio_bot_session";
  const TRANSCRIPT_KEY = "portfolio_bot_messages";
  const IS_LOCAL =
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "localhost";

  // Local dev talks straight to 127.0.0.1:8001; live tunnel uses same-origin /chat
  const API = IS_LOCAL ? "http://127.0.0.1:8001" : "";

  const WELCOME_TEXT =
    "Hey! I'm RAE, Aditya's fine-tuned portfolio AI. Ask me about his projects, deep learning work, or tech stack.";

  const STARTER_PROMPTS = [
    "What projects has Aditya built?",
    "What is his ML & Python stack?",
    "Tell me about Team Acroracerz",
  ];

  async function isTunnelOnline() {
    if (IS_LOCAL) return true;
    try {
      const res = await fetch("/__origin", { cache: "no-store" });
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data && data.chatEnabled);
    } catch (_) {
      return false;
    }
  }

  function loadTranscript() {
    try {
      const raw = sessionStorage.getItem(TRANSCRIPT_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveTranscript(items) {
    try {
      sessionStorage.setItem(TRANSCRIPT_KEY, JSON.stringify(items.slice(-30)));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function appendTranscript(kind, text) {
    const items = loadTranscript();
    items.push({ kind, text });
    saveTranscript(items);
  }

  function clearTranscript() {
    try {
      sessionStorage.removeItem(TRANSCRIPT_KEY);
    } catch (_) {
      // Ignore
    }
  }

  async function sendMessage(text) {
    const sessionId = localStorage.getItem(SESSION_KEY);

    const res = await fetch(`${API}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        ...(sessionId ? { session_id: sessionId } : {}),
      }),
    });

    if (res.status === 429) {
      throw new Error("Too many messages — please wait a moment.");
    }
    if (!res.ok) {
      throw new Error("Bot is unavailable right now.");
    }

    const data = await res.json();
    if (data.session_id) {
      localStorage.setItem(SESSION_KEY, data.session_id);
    }
    return data.reply;
  }

  async function resetChat() {
    const sessionId = localStorage.getItem(SESSION_KEY);
    clearTranscript();
    if (sessionId) {
      try {
        await fetch(`${API}/chat/${encodeURIComponent(sessionId)}`, {
          method: "DELETE",
        });
      } finally {
        localStorage.removeItem(SESSION_KEY);
      }
    }
  }

  function revealDemosNav() {
    document.querySelectorAll(".nav-demos").forEach((el) => {
      el.hidden = false;
    });
  }

  /* Shared chat controller used by both the mini widget and the full demos.html RAE stage */
  function attachChatController({ messagesEl, form, input, sendBtn, resetBtn }) {
    let isSending = false;

    function scrollToBottom() {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function addBubble(text, kind) {
      const bubble = document.createElement("div");
      bubble.className = `pbot-msg pbot-msg--${kind}`;
      bubble.textContent = text;
      messagesEl.appendChild(bubble);
      scrollToBottom();
      return bubble;
    }

    function addTypingIndicator() {
      const bubble = document.createElement("div");
      bubble.className = "pbot-msg pbot-msg--bot pbot-typing";
      bubble.setAttribute("aria-label", "RAE is typing");
      bubble.innerHTML = "<span></span><span></span><span></span>";
      messagesEl.appendChild(bubble);
      scrollToBottom();
      return bubble;
    }

    function renderInitial() {
      messagesEl.innerHTML = "";
      addBubble(WELCOME_TEXT, "bot");

      const existing = loadTranscript();
      if (existing.length > 0) {
        for (const msg of existing) {
          addBubble(msg.text, msg.kind);
        }
        return;
      }

      const starters = document.createElement("div");
      starters.className = "pbot-starters";
      for (const prompt of STARTER_PROMPTS) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "pbot-chip";
        chip.textContent = prompt;
        chip.addEventListener("click", () => {
          starters.remove();
          handleSend(prompt);
        });
        starters.appendChild(chip);
      }
      messagesEl.appendChild(starters);
      scrollToBottom();
    }

    function setBusy(busy) {
      isSending = busy;
      input.disabled = busy;
      sendBtn.disabled = busy;
      if (resetBtn) resetBtn.disabled = busy;
    }

    function autoResize() {
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 104)}px`;
    }

    async function handleSend(rawText) {
      const text = rawText.trim();
      if (!text || isSending) return;

      const existingStarters = messagesEl.querySelector(".pbot-starters");
      if (existingStarters) existingStarters.remove();

      addBubble(text, "user");
      appendTranscript("user", text);
      input.value = "";
      autoResize();
      setBusy(true);

      const typing = addTypingIndicator();
      try {
        const reply = await sendMessage(text);
        const cleanReply = reply || "(No response)";
        typing.remove();
        addBubble(cleanReply, "bot");
        appendTranscript("bot", cleanReply);
      } catch (err) {
        typing.remove();
        addBubble(err.message || "Bot is unavailable right now.", "error");
      } finally {
        setBusy(false);
        input.focus();
      }
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        if (isSending) return;
        setBusy(true);
        try {
          await resetChat();
        } catch (_) {
          localStorage.removeItem(SESSION_KEY);
          clearTranscript();
        } finally {
          renderInitial();
          setBusy(false);
          input.focus();
        }
      });
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      handleSend(input.value);
    });

    input.addEventListener("input", autoResize);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend(input.value);
      }
    });

    renderInitial();
  }

  function mountMiniChatbot() {
    const root = document.createElement("div");
    root.className = "pbot-root";
    root.innerHTML = `
      <section class="pbot-panel" id="pbot-panel" role="dialog" aria-label="Chat with RAE, Aditya's AI bot" aria-hidden="true">
        <header class="pbot-header">
          <div class="pbot-header__id">
            <img class="pbot-header__avatar" src="assets/avatar.svg" alt="" width="36" height="36">
            <div>
              <h2 class="pbot-header__title">RAE</h2>
              <p class="pbot-header__sub"><span class="pbot-dot" aria-hidden="true"></span>online</p>
            </div>
          </div>
          <div class="pbot-header__actions">
            <a class="pbot-icon-btn" href="demos.html#rae" title="Continue in Live Demos">full &nearr;</a>
            <button type="button" class="pbot-icon-btn" id="pbot-reset" title="Reset conversation">reset</button>
            <button type="button" class="pbot-icon-btn pbot-icon-btn--close" id="pbot-close" aria-label="Close chat">&times;</button>
          </div>
        </header>

        <div class="pbot-messages" id="pbot-messages" aria-live="polite"></div>

        <form class="pbot-form" id="pbot-form">
          <textarea
            class="pbot-input"
            id="pbot-input"
            rows="1"
            placeholder="Ask RAE about my projects, skills..."
            aria-label="Message"
            maxlength="1000"
          ></textarea>
          <button type="submit" class="pbot-send" id="pbot-send">send</button>
        </form>
      </section>

      <button type="button" class="pbot-fab" id="pbot-fab" aria-expanded="false" aria-controls="pbot-panel">
        <span class="pbot-fab__avatar-wrap" aria-hidden="true">
          <img class="pbot-fab__avatar" src="assets/avatar.svg" alt="" width="28" height="28">
          <span class="pbot-dot"></span>
        </span>
        <span>chat with RAE</span>
      </button>
    `;

    document.body.appendChild(root);

    const panel = root.querySelector("#pbot-panel");
    const fab = root.querySelector("#pbot-fab");
    const closeBtn = root.querySelector("#pbot-close");
    const resetBtn = root.querySelector("#pbot-reset");
    const messagesEl = root.querySelector("#pbot-messages");
    const form = root.querySelector("#pbot-form");
    const input = root.querySelector("#pbot-input");
    const sendBtn = root.querySelector("#pbot-send");

    let isOpen = false;

    function setOpen(next) {
      isOpen = next;
      panel.classList.toggle("is-open", isOpen);
      panel.setAttribute("aria-hidden", String(!isOpen));
      fab.setAttribute("aria-expanded", String(isOpen));
      if (isOpen) {
        setTimeout(() => input.focus(), 80);
      }
    }

    fab.addEventListener("click", () => setOpen(!isOpen));
    closeBtn.addEventListener("click", () => setOpen(false));

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen) {
        setOpen(false);
        fab.focus();
      }
    });

    attachChatController({ messagesEl, form, input, sendBtn, resetBtn });
  }

  function mountFullDemoPage() {
    const liveEl = document.getElementById("demo-live");
    const offlineEl = document.getElementById("demo-offline");
    const gridEl = document.getElementById("demo-grid");
    const raeCardCta = document.getElementById("rae-card-cta");

    if (offlineEl) offlineEl.hidden = true;
    if (liveEl) liveEl.hidden = false;

    const messagesEl = document.getElementById("rae-full-messages");
    const form = document.getElementById("rae-full-form");
    const input = document.getElementById("rae-full-input");
    const sendBtn = document.getElementById("rae-full-send");
    const resetBtn = document.getElementById("rae-full-reset");

    const demoViews = Array.from(document.querySelectorAll("[data-demo-view]"));
    let raeMounted = false;

    function updateCardCta() {
      if (!raeCardCta) return;
      const hasHistory = loadTranscript().length > 0;
      raeCardCta.innerHTML = hasHistory
        ? "continue chat &rarr;"
        : "launch demo &rarr;";
    }

    function openDemo(demoId, updateHash = true) {
      const target = demoViews.find(
        (el) => el.getAttribute("data-demo-view") === demoId
      );
      if (!target) {
        showGrid(false);
        return;
      }

      if (gridEl) gridEl.hidden = true;
      demoViews.forEach((el) => {
        el.hidden = el !== target;
      });

      if (demoId === "rae") {
        if (!raeMounted && messagesEl && form && input && sendBtn) {
          attachChatController({ messagesEl, form, input, sendBtn, resetBtn });
          raeMounted = true;
        }
        if (input) setTimeout(() => input.focus({ preventScroll: true }), 150);
      }

      if (updateHash && window.location.hash !== `#${demoId}`) {
        history.pushState(null, "", `#${demoId}`);
      }

      requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    function showGrid(updateHash = true) {
      demoViews.forEach((el) => {
        el.hidden = true;
      });
      if (gridEl) gridEl.hidden = false;
      updateCardCta();
      if (updateHash && window.location.hash) {
        history.pushState(null, "", window.location.pathname);
      }
    }

    document.querySelectorAll("[data-open-demo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openDemo(btn.getAttribute("data-open-demo"));
      });
    });

    document.querySelectorAll("[data-demo-back]").forEach((btn) => {
      btn.addEventListener("click", () => showGrid(true));
    });

    function syncFromHash() {
      const hashId = window.location.hash.replace(/^#/, "");
      if (hashId) {
        openDemo(hashId, false);
      } else {
        showGrid(false);
      }
    }

    window.addEventListener("hashchange", syncFromHash);
    updateCardCta();
    syncFromHash();
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const isDemosPage = document.body.dataset.page === "demos";
    const online = await isTunnelOnline();

    if (!online) {
      // On GitHub Pages backup (or when PC is offline):
      // keep demos nav tab hidden, never mount mini chatbot, and show offline notice if on demos.html
      if (isDemosPage) {
        const offlineEl = document.getElementById("demo-offline");
        if (offlineEl) offlineEl.hidden = false;
      }
      return;
    }

    revealDemosNav();

    if (isDemosPage) {
      mountFullDemoPage();
    } else {
      mountMiniChatbot();
    }
  });
})();
