# 成长金管家 Web Demo

这是「成长金管家」比赛演示用的移动端 Web 高保真原型，模拟微信小程序核心流程。

## 功能范围

- 假登录：点击「微信一键登录」进入体验。
- 空状态开始：首次进入没有预设家庭数据。
- AI 对话建档：填写孩子年龄、城市、教育路线、家庭收入、已有储蓄、月储蓄预算。
- 教育金测算：正常连接 DeepSeek 时必须使用 AI 校准估算；只有 AI 不可用或超时时才切换本地透明公式。
- 焦虑消费识别：添加育儿支出后，识别必要型、成长型、焦虑型、低效型。
- 家庭教育资金行动计划：汇总储蓄计划、支出优化和断供风险提示。
- 轻量保障承接：展示稳健储备型、成长保障型、父母守护型三类保障方向。
- 完成页：生成演示版教育金保障建议书摘要。

## 本地启动

### 方式一：纯静态体验

```bash
cd /Users/shizhongzhi/Documents/Codex/招行复赛/成长金管家-web-demo
python3 -m http.server 5173
```

打开：

```text
http://localhost:5173/
```

如需让同一局域网手机访问，可将 `localhost` 替换成本机局域网 IP。

### 方式二：接入 DeepSeek 大模型体验

先设置环境变量，再启动 Node 服务。不要把 API Key 写进前端文件：

```bash
cd /Users/shizhongzhi/Documents/Codex/招行复赛/成长金管家-web-demo
export DEEPSEEK_API_KEY="你的 DeepSeek API Key"
npm start
```

可选指定模型：

```bash
export DEEPSEEK_MODEL="deepseek-v4-pro"
```

也可以复制 `.env.example` 为 `.env`，把 Key 填到 `.env` 中；`.env` 已被 `.gitignore` 排除。

打开：

```text
http://localhost:5173/
```

如果没有设置 `DEEPSEEK_API_KEY`，页面会自动使用本地透明公式估算，不影响完整流程体验。正常连接 DeepSeek 时，测算页会先显示「DeepSeek AI 正在分析」，等 AI 返回后再展示测算结果。

## 多人体验说明

本 Demo 可纯静态运行，也可通过 `server.js` 接入大模型估算。每位评委在自己手机浏览器中独立运行，输入数据保存在各自浏览器的 `localStorage` 中，互不影响。

页面中提供「重置」和「重新开始体验」按钮，可清空当前设备的演示数据。

## 合规边界

- 不展示具体保险产品。
- 不展示收益率。
- 不承诺保本或未来领取结果。
- 只推荐保障类型和预算方向，具体产品由银行持牌顾问进一步确认。
