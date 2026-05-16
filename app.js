const STORAGE_KEY = "growth-jinguanjia-demo-v1";
const AI_TIMEOUT_MS = 18000;

const defaultState = {
  loggedIn: false,
  current: "login",
  profile: {},
  aiEstimate: null,
  aiStatus: "idle",
  aiError: "",
  expenses: [],
  toast: "",
};

const steps = ["status", "profile", "estimate", "expenses", "plan", "protection", "finish"];

const pageTitles = {
  login: "AI亲子教育资金规划工具",
  status: "查看资金状态",
  profile: "AI对话建档",
  estimate: "教育金测算",
  expenses: "焦虑消费识别",
  plan: "家庭教育资金行动计划",
  protection: "轻量保障承接",
  finish: "教育金保障建议书",
};

const routeLabels = {
  public: "公立为主",
  private: "民办/特色路线",
  international: "国际路线",
  unsure: "暂未确定",
};

const cityLabels = {
  first: "一线城市",
  newFirst: "新一线城市",
  second: "二线城市",
  other: "其他城市",
};

let state = loadState();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchWithTimeout(url, options, timeoutMs) {
  return new Promise((resolve, reject) => {
    const canAbort = typeof AbortController !== "undefined";
    const controller = canAbort ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error("AI_TIMEOUT"));
    }, timeoutMs);
    const requestOptions = controller ? { ...options, signal: controller.signal } : options;
    fetch(url, requestOptions)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? { ...defaultState, ...JSON.parse(stored) } : { ...defaultState };
  } catch {
    return { ...defaultState };
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function resetAll() {
  localStorage.removeItem(STORAGE_KEY);
  state = { ...defaultState };
  render();
}

function setPage(page) {
  state.current = page;
  state.toast = "";
  persist();
  render();
}

function showToast(message) {
  state.toast = message;
  render();
}

function hasProfile() {
  const p = state.profile;
  return Boolean(p.age && p.city && p.route && p.income && p.monthlyCapacity);
}

function money(value) {
  const amount = Number(value || 0);
  return `¥${Math.round(amount).toLocaleString("zh-CN")}`;
}

function wan(value) {
  const amount = Number(value || 0);
  return `${amount.toFixed(1)}万`;
}

function getStage(age) {
  const n = Number(age || 0);
  if (n <= 6) return { label: "幼儿园阶段", key: "kindergarten", focus: "启蒙、托育和兴趣体验" };
  if (n <= 12) return { label: "小学阶段", key: "primary", focus: "兴趣特长、素质教育和学科启蒙" };
  if (n <= 15) return { label: "初中阶段", key: "middle", focus: "升学、补课和竞赛压力" };
  return { label: "高中早期", key: "high", focus: "高考、国际路线和大学准备" };
}

function profileKey(profile = state.profile) {
  return JSON.stringify({
    age: Number(profile.age || 0),
    city: profile.city || "",
    route: profile.route || "",
    income: Number(profile.income || 0),
    savings: Number(profile.savings || 0),
    monthlyCapacity: Number(profile.monthlyCapacity || 0),
  });
}

function getRemainingSegments(age) {
  const n = Number(age || 0);
  return [
    { label: "幼儿园", years: n <= 6 ? Math.max(0, 7 - n) : 0, annualWan: 2.6 },
    { label: "小学", years: n <= 12 ? Math.max(0, 13 - Math.max(n, 7)) : 0, annualWan: 2.8 },
    { label: "初中", years: n <= 15 ? Math.max(0, 16 - Math.max(n, 13)) : 0, annualWan: 4.2 },
    { label: "高中", years: n <= 16 ? Math.max(1, 19 - Math.max(n, 16)) : 0, annualWan: 4.8 },
    { label: "大学", years: 4, annualWan: 4.5 },
  ].filter((item) => item.years > 0);
}

function hasMatchedAiEstimate(profile = state.profile) {
  return Boolean(
    state.aiEstimate &&
      state.aiEstimate.profileKey === profileKey(profile) &&
      Number(state.aiEstimate.totalWan) > 0
  );
}

function estimateEducation() {
  const p = state.profile;
  if (!hasProfile()) return null;

  const age = Number(p.age);
  const stage = getStage(age);
  const cityFactor = {
    first: 1.15,
    newFirst: 1,
    second: 0.88,
    other: 0.76,
  }[p.city] || 1;
  const routeFactor = {
    public: 1,
    private: 1.32,
    international: 2.35,
    unsure: 1.12,
  }[p.route] || 1;

  const localSegments = getRemainingSegments(age).map((item) => ({
    ...item,
    costWan: item.years * item.annualWan * cityFactor * routeFactor,
  }));
  const localTotalWan = localSegments.reduce((sum, item) => sum + item.costWan, 0);
  const localRemainingYears = localSegments.reduce((sum, item) => sum + Number(item.years || 0), 0);
  const matchedAi = hasMatchedAiEstimate(p);
  const estimateSegments =
    matchedAi && state.aiEstimate.segments?.length ? state.aiEstimate.segments : localSegments;
  const totalWan = matchedAi ? Number(state.aiEstimate.totalWan) : localTotalWan;
  const savingsWan = Number(p.savings || 0);
  const gapWan = Math.max(0, totalWan - savingsWan);
  const remainingYears = localRemainingYears || Math.max(2, 18 - age);
  const planYears = Math.max(1, remainingYears);
  const conservative = gapWan > 0 ? Math.ceil((gapWan * 10000) / (planYears * 12) / 100) * 100 : 0;
  const balanced = Math.ceil((conservative * 1.12) / 100) * 100;
  const proactive = Math.ceil((conservative * 1.25) / 100) * 100;
  const capacity = Number(p.monthlyCapacity || 0);
  const income = Number(p.income || 0);
  const pressure = income ? balanced / income : 0;

  return {
    stage,
    totalWan,
    localTotalWan,
    source: matchedAi ? "大模型校准估算" : "基础测算模型估算",
    segments: estimateSegments,
    aiRationale: matchedAi ? state.aiEstimate.rationale : "",
    assumptions: matchedAi ? state.aiEstimate.assumptions : [
      `${cityLabels[p.city]}按区域教育综合支出系数 ${cityFactor} 估算`,
      `${routeLabels[p.route]}按路线系数 ${routeFactor} 估算`,
      "费用范围包含校内教育、基础课外学习和大学阶段准备，不包含购房、留学极端高支出等非普遍项目",
    ],
    savingsWan,
    gapWan,
    planYears,
    monthly: { conservative, balanced, proactive },
    capacity,
    income,
    pressure,
    status:
      balanced <= capacity
        ? "当前月储蓄预算基本可覆盖均衡方案"
        : "当前月储蓄预算低于均衡方案，建议结合支出优化逐步补足",
  };
}

function openEstimate(forceAi = false) {
  const needsAi = hasProfile() && (forceAi || !hasMatchedAiEstimate());
  state.current = "estimate";
  state.toast = "";
  if (needsAi) {
    state.aiStatus = "loading";
    state.aiEstimate = null;
    state.aiError = "";
  }
  persist();
  render();
  if (needsAi) {
    requestAiEstimate();
  }
}

function classifyExpense(item) {
  const name = item.name || "";
  const amount = Number(item.amount || 0);
  const capacity = Number(state.profile.monthlyCapacity || 0);
  const lowUse = item.usage === "low" || item.usage === "unused";
  const strongUse = item.usage === "high";
  const weakRelation = item.relation === "follow" || item.relation === "unclear";
  const highPressure = capacity > 0 && amount > capacity * 0.45;

  if (/学费|托育|教材|校服|餐费|基础/.test(name) || item.relation === "necessary") {
    return {
      type: "必要型",
      tone: "green",
      advice: "属于基础教育或照护支出，建议纳入固定预算管理。",
    };
  }
  if (strongUse && item.relation === "strong" && !highPressure) {
    return {
      type: "成长型",
      tone: "purple",
      advice: "与孩子阶段目标相关且使用稳定，可作为长期成长投入保留。",
    };
  }
  if (/重复|闲置/.test(name) && lowUse) {
    return {
      type: "低效型",
      tone: "red",
      advice: "使用频率低且目标关联弱，建议暂停续费或减少重复购买。",
    };
  }
  if (weakRelation || highPressure || lowUse) {
    return {
      type: "焦虑型",
      tone: "orange",
      advice: "疑似由跟风或升学焦虑驱动，建议先观察使用频率再决定是否续费。",
    };
  }
  return {
    type: "成长型",
    tone: "purple",
    advice: "具备阶段相关性，可继续观察孩子兴趣和投入产出。",
  };
}

function addExpense(item) {
  const result = classifyExpense(item);
  state.expenses.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    ...item,
    amount: Number(item.amount || 0),
    ...result,
  });
  persist();
  render();
}

async function requestAiEstimate() {
  if (!hasProfile()) return;
  const key = profileKey();
  state.aiStatus = "loading";
  state.aiEstimate = null;
  persist();
  render();
  try {
    const response = await fetchWithTimeout(
      "./api/ai-estimate",
      {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profile: state.profile,
        localEstimate: {
          ...estimateEducation(),
          profileKey: key,
        },
      }),
      },
      AI_TIMEOUT_MS
    );
    await sleep(450);
    if (!response.ok) throw new Error(`AI endpoint ${response.status}`);
    const data = await response.json();
    if (!data || !Number(data.totalWan)) throw new Error("AI response missing totalWan");
    state.aiEstimate = {
      profileKey: key,
      totalWan: Number(data.totalWan),
      assumptions: Array.isArray(data.assumptions) ? data.assumptions.slice(0, 4) : [],
      segments: Array.isArray(data.segments) ? data.segments : [],
      rationale: data.rationale || "",
      confidence: data.confidence || "中",
    };
    state.aiStatus = "ready";
    persist();
    render();
  } catch (error) {
    state.aiStatus = "fallback";
    state.aiError = error.message === "AI_TIMEOUT" ? "AI 连接超时，已切换基础测算模型。" : "AI 暂时不可用，已切换基础测算模型。";
    persist();
    render();
  }
}

function expenseSummary() {
  const summary = {
    "必要型": 0,
    "成长型": 0,
    "焦虑型": 0,
    "低效型": 0,
  };
  for (const item of state.expenses) {
    summary[item.type] += Number(item.amount || 0);
  }
  return summary;
}

function optimizationAmount() {
  return state.expenses
    .filter((item) => item.type === "焦虑型" || item.type === "低效型")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
}

function renderShell() {
  const current = state.current;
  document.querySelector("#pageTitle").textContent = pageTitles[current] || pageTitles.status;
  document.querySelector("#backBtn").classList.toggle("hidden", current === "login" || current === "status");
  document.querySelector("#resetBtn").classList.toggle("hidden", !state.loggedIn);
  document.querySelector("#progressWrap").classList.toggle("hidden", current === "login");

  const index = Math.max(0, steps.indexOf(current));
  const percent = current === "login" ? 0 : Math.round(((index + 1) / steps.length) * 100);
  document.querySelector("#progressText").textContent = current === "login" ? "流程进度" : `第 ${index + 1} / ${steps.length} 步`;
  document.querySelector("#progressPercent").textContent = `${percent}%`;
  document.querySelector("#progressBar").style.width = `${percent}%`;
}

function render() {
  if (!state.loggedIn && state.current !== "login") {
    state.current = "login";
  }
  renderShell();
  const screen = document.querySelector("#screen");
  const html = {
    login: renderLogin,
    status: renderStatus,
    profile: renderProfile,
    estimate: renderEstimate,
    expenses: renderExpenses,
    plan: renderPlan,
    protection: renderProtection,
    finish: renderFinish,
  }[state.current]();
  screen.innerHTML = `${html}${state.toast ? `<div class="toast">${state.toast}</div>` : ""}`;
}

function renderLogin() {
  return document.querySelector("#loginScreen").innerHTML;
}

function renderStatus() {
  const estimate = estimateEducation();
  if (!estimate) {
    return `
      <div class="hero-card">
        <h2>还没有生成孩子的教育资金计划</h2>
        <p>完成 3 分钟 AI 建档后查看测算结果。所有数据只保存在当前浏览器，用于比赛演示体验。</p>
      </div>
      <div class="empty-card">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 19V7l7-4 7 4v12" /><path d="M9 19v-6h6v6" /><path d="M4 19h16" /></svg>
        </div>
        <h2>从空白家庭档案开始</h2>
        <p class="muted">请输入孩子年龄、城市、教育路线、家庭收入和已有储蓄，AI 会生成专属教育资金方案。</p>
        <div class="button-stack">
          <button class="primary-button" data-action="start-profile" type="button">开始 AI 建档</button>
        </div>
      </div>
      <div class="section-title"><h3>体验说明</h3></div>
      <div class="grid">
        <div class="status-line"><span class="status-dot"></span><span>无需真实账号，点击登录后即可体验小程序核心流程。</span></div>
        <div class="status-line"><span class="status-dot"></span><span>每位评委在自己手机浏览器中独立计算，数据互不影响。</span></div>
        <div class="status-line"><span class="status-dot"></span><span>流程不会直接推荐具体保险产品，保障承接由银行顾问确认。</span></div>
      </div>
    `;
  }

  const anxiety = expenseSummary()["焦虑型"];
  const totalExpense = state.expenses.reduce((sum, item) => sum + item.amount, 0);
  const anxietyRate = totalExpense ? Math.round((anxiety / totalExpense) * 100) : 0;
  return `
    <div class="hero-card">
      <h2>${estimate.stage.label} · ${routeLabels[state.profile.route]}</h2>
      <p>${cityLabels[state.profile.city]}家庭教育资金画像已生成，可继续查看测算、支出识别和保障建议。</p>
    </div>
    <div class="metrics">
      <div class="metric-card">
        <span>教育金缺口</span>
        <strong>${wan(estimate.gapWan)}</strong>
      </div>
      <div class="metric-card green">
        <span>均衡月储蓄</span>
        <strong>${money(estimate.monthly.balanced)}</strong>
      </div>
      <div class="metric-card orange">
        <span>可优化支出</span>
        <strong>${money(optimizationAmount())}</strong>
      </div>
      <div class="metric-card purple">
        <span>焦虑型占比</span>
        <strong>${anxietyRate}%</strong>
      </div>
    </div>
    <div class="risk-card">
      <h3>本月风险提醒</h3>
      <p>${estimate.status}。建议继续完成焦虑消费识别，并查看教育金断供风险。</p>
    </div>
    <div class="button-stack">
      <button class="primary-button" data-action="go-estimate" type="button">查看教育金测算</button>
      <button class="secondary-button" data-action="start-profile" type="button">重新调整家庭档案</button>
    </div>
  `;
}

function renderProfile() {
  const p = state.profile;
  return `
    <div class="chat-list">
      <div class="bubble ai">我会先了解孩子阶段和家庭现金流，再测算未来教育金缺口。请填写下面几项关键信息。</div>
      <div class="bubble ai">信息越接近真实，后面的月储蓄计划和风险提示越有参考价值。</div>
    </div>
    <form class="form-card" id="profileForm">
      <div class="field">
        <label for="age">孩子年龄</label>
        <input id="age" name="age" type="number" min="3" max="16" inputmode="numeric" placeholder="例如 8" value="${p.age || ""}" required />
      </div>
      <div class="field">
        <label for="city">所在城市</label>
        <select id="city" name="city" required>
          ${option("first", "一线城市", p.city)}
          ${option("newFirst", "新一线城市", p.city)}
          ${option("second", "二线城市", p.city)}
          ${option("other", "其他城市", p.city)}
        </select>
      </div>
      <div class="field">
        <label for="route">教育路线</label>
        <select id="route" name="route" required>
          ${option("public", "公立为主", p.route)}
          ${option("private", "民办/特色路线", p.route)}
          ${option("international", "国际路线", p.route)}
          ${option("unsure", "暂未确定", p.route)}
        </select>
      </div>
      <div class="two-col grid">
        <div class="field">
          <label for="income">家庭月收入</label>
          <input id="income" name="income" type="number" min="3000" step="500" inputmode="numeric" placeholder="30000" value="${p.income || ""}" required />
          <div class="help-text">单位：元</div>
        </div>
        <div class="field">
          <label for="savings">已有教育储蓄</label>
          <input id="savings" name="savings" type="number" min="0" step="1" inputmode="decimal" placeholder="10" value="${p.savings || ""}" />
          <div class="help-text">单位：万元</div>
        </div>
      </div>
      <div class="field">
        <label for="monthlyCapacity">每月可用于教育金储蓄</label>
        <input id="monthlyCapacity" name="monthlyCapacity" type="number" min="0" step="100" inputmode="numeric" placeholder="3000" value="${p.monthlyCapacity || ""}" required />
        <div class="help-text">用于判断月储蓄方案是否压迫家庭现金流。</div>
      </div>
      <button class="primary-button" data-action="save-profile" type="button">完成建档并测算</button>
    </form>
  `;
}

function option(value, label, selected) {
  return `<option value="${value}" ${selected === value ? "selected" : ""}>${label}</option>`;
}

function renderEstimate() {
  if (state.aiStatus === "loading") return renderAiLoading();
  const estimate = estimateEducation();
  if (!estimate) return noProfile();
  return `
    <div class="hero-card">
      <p class="label">预计资金缺口</p>
      <h2>${wan(estimate.gapWan)}</h2>
      <p>${estimate.stage.label}，规划周期约 ${estimate.planYears} 年。当前教育路线为 ${routeLabels[state.profile.route]}。</p>
      <div class="divider"></div>
      <p class="small-note">${estimate.source}${state.aiStatus === "fallback" ? `，${state.aiError || "当前 AI 服务繁忙，已使用基础测算模型。"}` : ""}</p>
    </div>
    <div class="metrics">
      <div class="metric-card">
        <span>教育金总需求</span>
        <strong>${wan(estimate.totalWan)}</strong>
      </div>
      <div class="metric-card green">
        <span>已有储蓄</span>
        <strong>${wan(estimate.savingsWan)}</strong>
      </div>
    </div>
    <div class="section-title"><h3>估算依据</h3><span>${estimate.source}</span></div>
    <div class="summary-card">
      <p>${estimate.aiRationale || "系统按孩子当前年龄计算剩余学段，并结合城市、教育路线和已有储蓄估算教育金缺口。该结果用于规划演示，不代表银行正式测算结果。"}</p>
      <div class="divider"></div>
      ${estimate.assumptions.map((item) => `<p class="small-note">• ${item}</p>`).join("")}
    </div>
    <div class="section-title"><h3>剩余学段拆分</h3></div>
    <div class="timeline">
      ${estimate.segments.map((item) => timelineItem(item.label, `${item.years || "-"} 年`, `预计 ${wan(Number(item.costWan || item.cost || 0))}`)).join("")}
    </div>
    <div class="section-title"><h3>月储蓄三档方案</h3><span>默认推荐均衡</span></div>
    <div class="plan-options">
      ${planOption("保守方案", estimate.monthly.conservative, `按剩余 ${estimate.planYears} 年学段平均摊还资金缺口。`)}
      ${planOption("均衡方案", estimate.monthly.balanced, "在保守方案基础上预留约 12% 缓冲，应对费用波动。", true)}
      ${planOption("进取方案", estimate.monthly.proactive, "在保守方案基础上预留约 25% 缓冲，更快补足缺口。")}
    </div>
    <div class="section-title"><h3>关键阶段时间轴</h3></div>
    <div class="timeline">
      ${timelineItem("现在", estimate.stage.label, estimate.stage.focus)}
      ${timelineItem("初中", "培训与升学支出上升", "建议预留弹性预算，避免临时挤压家庭现金流。")}
      ${timelineItem("高中", "大额教育支出临近", "提前检查教育金储备进度和断供风险。")}
      ${timelineItem("大学", "关键教育金领取/使用阶段", "需要确保储蓄、支出优化和保障计划形成闭环。")}
    </div>
    <div class="button-stack">
      <button class="primary-button" data-action="go-expenses" type="button">继续识别育儿支出</button>
      <button class="secondary-button" data-action="retry-ai-estimate" type="button">重新调用 AI 校准</button>
      <button class="ghost-button" data-action="start-profile" type="button">修改建档信息</button>
    </div>
  `;
}

function renderAiLoading() {
  return `
    <div class="hero-card">
      <p class="label">DeepSeek AI 正在分析</p>
      <h2>正在生成教育金测算</h2>
      <p>AI 正在结合孩子成长阶段、所在城市、教育路线和家庭现金流，生成专属教育资金规划。</p>
    </div>
    <div class="empty-card">
      <div class="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M12 3v3" /><path d="M12 18v3" /><path d="M3 12h3" /><path d="M18 12h3" /><path d="M5.6 5.6l2.1 2.1" /><path d="M16.3 16.3l2.1 2.1" /><path d="M18.4 5.6l-2.1 2.1" /><path d="M7.7 16.3l-2.1 2.1" /></svg>
      </div>
      <h2>正在建立家庭教育资金画像</h2>
      <p class="muted">系统会先理解家庭目标和现金流，再输出教育金缺口、月储蓄建议和关键阶段提醒。</p>
    </div>
    <div class="section-title"><h3>分析进度</h3></div>
    <div class="grid">
      <div class="status-line"><span class="status-dot"></span><span>识别孩子当前成长阶段与教育路线</span></div>
      <div class="status-line"><span class="status-dot"></span><span>拆分小学、初中、高中、大学关键费用</span></div>
      <div class="status-line"><span class="status-dot"></span><span>生成月储蓄方案与可解释依据</span></div>
    </div>
  `;
}

function planOption(title, amount, text, recommended = false) {
  return `
    <div class="plan-card ${recommended ? "recommended" : ""}">
      ${recommended ? '<span class="tag green">推荐</span>' : ""}
      <h3>${title} · ${money(amount)}/月</h3>
      <p>${text}</p>
    </div>
  `;
}

function timelineItem(time, title, text) {
  return `
    <div class="timeline-item">
      <time>${time}</time>
      <div><strong>${title}</strong><span>${text}</span></div>
    </div>
  `;
}

function renderExpenses() {
  if (!hasProfile()) return noProfile();
  const summary = expenseSummary();
  return `
    <div class="hero-card">
      <h2>先判断这笔钱是否值得</h2>
      <p>添加 2-4 笔育儿支出，AI 会按必要型、成长型、焦虑型、低效型进行识别。</p>
    </div>
    <div class="section-title"><h3>快捷添加</h3><span>可模拟常见支出</span></div>
    <div class="chips">
      ${quickButton("托育费", "3000", "high", "necessary")}
      ${quickButton("钢琴课续费", "2400", "high", "strong")}
      ${quickButton("英语启蒙课续费", "2400", "low", "unclear")}
      ${quickButton("游学营定金", "6000", "unused", "follow")}
      ${quickButton("画材重复采购", "800", "low", "unclear")}
    </div>
    <div class="section-title"><h3>自定义支出</h3></div>
    <form class="form-card" id="expenseForm">
      <div class="field">
        <label for="expenseName">支出名称</label>
        <input id="expenseName" name="name" placeholder="例如 篮球课续费" />
      </div>
      <div class="two-col grid">
        <div class="field">
          <label for="expenseAmount">金额</label>
          <input id="expenseAmount" name="amount" type="number" min="1" inputmode="numeric" placeholder="1800" />
        </div>
        <div class="field">
          <label for="expenseUsage">使用频率</label>
          <select id="expenseUsage" name="usage">
            <option value="high">每周 3 次以上</option>
            <option value="normal">每周 1-2 次</option>
            <option value="low">偶尔使用</option>
            <option value="unused">尚未开始</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="expenseRelation">与孩子阶段目标的关系</label>
        <select id="expenseRelation" name="relation">
          <option value="strong">高度相关</option>
          <option value="normal">一般相关</option>
          <option value="unclear">不太确定</option>
          <option value="follow">主要是跟风/担心落后</option>
          <option value="necessary">基础必要支出</option>
        </select>
      </div>
      <button class="secondary-button" data-action="add-custom-expense" type="button">添加并识别</button>
    </form>
    <div class="section-title"><h3>识别结果</h3><span>${state.expenses.length} 笔</span></div>
    ${
      state.expenses.length
        ? `<div class="category-grid">
            ${categoryCard("必要型", summary["必要型"], "green")}
            ${categoryCard("成长型", summary["成长型"], "purple")}
            ${categoryCard("焦虑型", summary["焦虑型"], "orange")}
            ${categoryCard("低效型", summary["低效型"], "red")}
          </div>
          <div class="grid" style="margin-top:12px">${state.expenses.map(expenseCard).join("")}</div>`
        : `<div class="empty-card"><p class="muted">还没有添加支出。建议先点选 2-4 个快捷支出，再查看 AI 识别结果。</p></div>`
    }
    <div class="button-stack">
      <button class="primary-button" data-action="go-plan" type="button">生成家庭行动计划</button>
    </div>
  `;
}

function quickButton(name, amount, usage, relation) {
  return `<button class="chip" data-action="add-quick-expense" data-name="${name}" data-amount="${amount}" data-usage="${usage}" data-relation="${relation}" type="button">${name}</button>`;
}

function categoryCard(type, amount, tone) {
  return `
    <div class="category-card">
      <span class="tag ${tone}">${type}</span>
      <strong>${money(amount)}</strong>
      <p class="small-note">本轮识别金额</p>
    </div>
  `;
}

function expenseCard(item) {
  return `
    <div class="expense-card">
      <div class="expense-head">
        <div>
          <span class="tag ${item.tone}">${item.type}</span>
          <h3>${item.name}</h3>
        </div>
        <span class="expense-amount">${money(item.amount)}</span>
      </div>
      <p>${item.advice}</p>
      <button class="small-button" data-action="remove-expense" data-id="${item.id}" type="button">移除</button>
    </div>
  `;
}

function renderPlan() {
  const estimate = estimateEducation();
  if (!estimate) return noProfile();
  const opt = optimizationAmount();
  const optText = opt
    ? `本轮识别出 ${money(opt)} 可优先复盘支出，可用于补足教育金储蓄。`
    : "当前尚未识别出明显可优化支出，建议保持月度复盘。";

  return `
    <div class="hero-card">
      <p class="label">教育目标摘要</p>
      <h2>${estimate.stage.label} · ${cityLabels[state.profile.city]}</h2>
      <p>${routeLabels[state.profile.route]}，预计教育金缺口 ${wan(estimate.gapWan)}。</p>
    </div>
    <div class="grid" style="margin-top:14px">
      <div class="summary-card">
        <span class="tag green">每月储蓄</span>
        <h3>${money(estimate.monthly.balanced)} / 月</h3>
        <p>建议采用均衡方案，并在每月固定日期自动复盘完成度。</p>
      </div>
      <div class="summary-card">
        <span class="tag orange">支出优化</span>
        <h3>${money(opt)} 可复盘</h3>
        <p>${optText}</p>
      </div>
      <div class="risk-card">
        <h3>断供风险提示</h3>
        <p>当前教育金计划依赖父母未来 12 年持续储蓄。如果家庭主要收入来源发生中断，孩子教育金目标可能受到影响，建议配置教育金保障工具或父母基础保障。</p>
      </div>
    </div>
    <div class="button-stack">
      <button class="primary-button" data-action="go-protection" type="button">查看轻量保障方案</button>
      <button class="ghost-button" data-action="go-expenses" type="button">继续调整支出</button>
    </div>
  `;
}

function renderProtection() {
  const estimate = estimateEducation();
  if (!estimate) return noProfile();
  const cards = [
    {
      title: "稳健储备型",
      tag: "强制储蓄",
      fit: "希望强制储蓄、追求确定性的家庭",
      form: "教育年金 / 储蓄型保险",
      value: "按期缴费，未来在关键教育阶段领取",
    },
    {
      title: "成长保障型",
      tag: "孩子风险",
      fit: "希望兼顾孩子健康风险和教育储备的家庭",
      form: "少儿重疾 + 教育金组合",
      value: "覆盖健康风险，同时保护教育计划",
    },
    {
      title: "父母守护型",
      tag: "断供防护",
      fit: "家庭收入依赖父母一方或双方的家庭",
      form: "父母定寿 / 重疾 / 意外保障",
      value: "防止父母收入中断导致教育金计划断供",
    },
  ];
  return `
    <div class="risk-card">
      <h3>风险提示</h3>
      <p>当前教育金计划依赖父母未来 12 年持续储蓄。如果家庭主要收入来源发生中断，孩子教育金目标可能受到影响，建议配置教育金保障工具或父母基础保障。</p>
    </div>
    <div class="section-title"><h3>保障方案卡片</h3><span>只推荐类型</span></div>
    <div class="grid">
      ${cards
        .map(
          (card) => `
          <div class="protection-card">
            <span class="tag">${card.tag}</span>
            <h3>${card.title}</h3>
            <p><strong>适合：</strong>${card.fit}</p>
            <p><strong>形式：</strong>${card.form}</p>
            <p><strong>价值：</strong>${card.value}</p>
            <div class="divider"></div>
            <div class="grid">
              <button class="small-button" data-action="bank-action" data-message="已记录顾问测算预约意向，演示版不会提交真实信息。" type="button">预约银行顾问测算</button>
              <button class="small-button" data-action="bank-action" data-message="适配产品需由银行持牌顾问进一步确认。" type="button">查看适配产品</button>
              <button class="small-button" data-action="go-finish" type="button">生成教育金保障建议书</button>
            </div>
          </div>
        `
        )
        .join("")}
    </div>
    <div class="section-title"><h3>合规表达</h3></div>
    <div class="summary-card">
      <p>AI 根据家庭教育目标和现金流情况，推荐保障类型与预算区间，具体产品由银行持牌顾问进一步确认。</p>
    </div>
  `;
}

function renderFinish() {
  const estimate = estimateEducation();
  if (!estimate) return noProfile();
  return `
    <div class="hero-card">
      <p class="label">方案书已生成</p>
      <h2>家庭教育金保障建议书</h2>
      <p>本建议书基于当前输入生成，仅用于比赛演示和顾问沟通，具体金融产品由银行持牌顾问进一步确认。</p>
    </div>
    <div class="grid" style="margin-top:14px">
      <div class="summary-card">
        <span class="tag green">核心计划</span>
        <h3>${money(estimate.monthly.balanced)} / 月</h3>
        <p>围绕 ${estimate.stage.label} 的教育目标，预计缺口 ${wan(estimate.gapWan)}，建议按月储蓄并持续复盘。</p>
      </div>
      <div class="summary-card">
        <span class="tag orange">支出优化</span>
        <h3>${money(optimizationAmount())}</h3>
        <p>优先复盘焦虑型和低效型支出，将可优化预算回流到教育金计划。</p>
      </div>
      <div class="summary-card">
        <span class="tag purple">保障承接</span>
        <h3>三类保障方向</h3>
        <p>稳健储备型、成长保障型、父母守护型，均需由银行顾问进一步确认适配产品。</p>
      </div>
    </div>
    <div class="button-stack">
      <button class="primary-button" data-action="bank-action" data-message="已生成演示版建议书，可用于视频讲解和评委体验。" type="button">查看建议书摘要</button>
      <button class="secondary-button" data-action="bank-action" data-message="已记录顾问预约意向，演示版不会提交真实信息。" type="button">预约银行顾问完善方案</button>
      <button class="ghost-button" data-action="reset" type="button">重新开始体验</button>
    </div>
  `;
}

function noProfile() {
  return `
    <div class="empty-card">
      <h2>请先完成 AI 建档</h2>
      <p class="muted">教育金测算需要孩子年龄、城市、教育路线、收入和已有储蓄等基础信息。</p>
      <div class="button-stack">
        <button class="primary-button" data-action="start-profile" type="button">去建档</button>
      </div>
    </div>
  `;
}

function readProfileForm() {
  const form = document.querySelector("#profileForm");
  const data = new FormData(form);
  const age = Number(data.get("age"));
  const income = Number(data.get("income"));
  const monthlyCapacity = Number(data.get("monthlyCapacity"));
  if (!age || age < 3 || age > 16) return { error: "孩子年龄需在 3-16 岁之间。" };
  if (!income || income <= 0) return { error: "请填写家庭月收入。" };
  if (!monthlyCapacity || monthlyCapacity < 0) return { error: "请填写每月可用于教育金储蓄的金额。" };
  return {
    profile: {
      age,
      city: data.get("city"),
      route: data.get("route"),
      income,
      savings: Number(data.get("savings") || 0),
      monthlyCapacity,
    },
  };
}

function readExpenseForm() {
  const form = document.querySelector("#expenseForm");
  const data = new FormData(form);
  const name = String(data.get("name") || "").trim();
  const amount = Number(data.get("amount") || 0);
  if (!name) return { error: "请填写支出名称。" };
  if (!amount || amount <= 0) return { error: "请填写有效金额。" };
  return {
    expense: {
      name,
      amount,
      usage: data.get("usage"),
      relation: data.get("relation"),
    },
  };
}

function goBack() {
  const currentIndex = steps.indexOf(state.current);
  if (currentIndex > 0) {
    setPage(steps[currentIndex - 1]);
  }
}

document.querySelector("#screen").addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  if (action === "login") {
    state.loggedIn = true;
    state.current = "status";
    persist();
    render();
  }
  if (action === "start-profile") setPage("profile");
  if (action === "go-estimate") openEstimate();
  if (action === "go-expenses") setPage("expenses");
  if (action === "go-plan") {
    if (!state.expenses.length) {
      showToast("请先添加至少一笔育儿支出，AI 才能识别焦虑消费。");
    } else {
      setPage("plan");
    }
  }
  if (action === "go-protection") setPage("protection");
  if (action === "go-finish") setPage("finish");
  if (action === "reset") resetAll();

  if (action === "save-profile") {
    const result = readProfileForm();
    if (result.error) {
      showToast(result.error);
      return;
    }
    state.profile = result.profile;
    state.aiEstimate = null;
    state.aiStatus = "loading";
    state.aiError = "";
    state.current = "estimate";
    state.toast = "";
    persist();
    render();
    await requestAiEstimate();
  }

  if (action === "retry-ai-estimate") {
    openEstimate(true);
  }

  if (action === "add-quick-expense") {
    addExpense({
      name: target.dataset.name,
      amount: Number(target.dataset.amount),
      usage: target.dataset.usage,
      relation: target.dataset.relation,
    });
  }

  if (action === "add-custom-expense") {
    const result = readExpenseForm();
    if (result.error) {
      showToast(result.error);
      return;
    }
    addExpense(result.expense);
  }

  if (action === "remove-expense") {
    state.expenses = state.expenses.filter((item) => item.id !== target.dataset.id);
    persist();
    render();
  }

  if (action === "bank-action") {
    showToast(target.dataset.message || "演示操作已完成。");
  }
});

document.querySelector("#backBtn").addEventListener("click", goBack);
document.querySelector("#resetBtn").addEventListener("click", resetAll);

render();
