# Agent Note: AI 素养课程是文件包，锁定是所属服务的会话事件

Status: implemented

[English](2026-12-02-ai-literacy-lesson-plugin.md) | 中文

## Problem

教师制作的 AI 素养课程需要在学生电脑上的 MoRanCode Desktop 中运行。课程除了提供模型可见的指引、阶段和活动，还限制学生对话可用的工具、沙箱上限、模型和输入时机。需要决定三件事：向学生电脑发送什么、在哪里执行课程规定的限制、如何连接 moran.school 班级。向学生电脑发送他人编写的代码，学校无法审查；用指引文字请求的限制，模型可能违反；绑定服务器的实现，没有服务器就无法测试。

## Decision

### 课程是文件包，读取它的代码只有一个官方宿主插件

学生电脑只接收课程文件包（YAML、Markdown、HTML）。读取文件包并打开课程对话的代码只有官方宿主插件 [`@morancode/literacy`](../../../../packages/moran/literacy/README.md)。每门课程生成一个隐藏预设（`PresetDefinition.hidden`），课程对话在开始时绑定到固定版本的副本，直到结束都使用该版本。模型可见的课程文字全部记录为会话事件（`literacy/lesson-bound` 等）以及预设和 runtime context。

### 锁定是所属服务的会话事件

课程限制不靠指引文字，而由拥有该能力的服务执行。沙箱上限由 `ctx.sandboxPolicy.setCeiling` 记录（事件 `sandbox/ceiling`），模型由 `agent.model.lock` 记录（`model/lock`），预设由 `ctx.agentPresets.lock` 记录（`agent-preset/lock`），各服务通过自己的 projection 读取。初始权限超过上限时降到上限，用户操作和提权批准则被拒绝。输入时机由会话控制器的提示准入策略（`registerPromptAdmission`，拒绝码 `session/prompt-refused`）阻止。literacy 在创建会话后、第一轮之前调用这些函数，并把依据记录在 `literacy/lesson-bound` 中。记录见[锁定事件持久化记录](../../../../docs/persistence-changes/2026-12-01-session-lock-events.zh.md)。

### 班级服务：一个定义，两个提供者

班级服务 `literacyClassroom` 是 literacy 内的抽象定义（`src/classroom`），消费者是运行时桥、部署、提交和实时查看。提供者有两个：moran.school HTTP 提供者 [`@morancode/literacy-moran-school`](../../../../packages/moran/literacy-moran-school/README.md) 和单机文件提供者 [`@morancode/literacy-local`](../../../../packages/moran/literacy-local/README.md)。两个提供者通过同一张契约测试表。

## Alternatives considered

**为每门课程分发代码插件。** 教师编写的代码会在学生电脑上运行，破坏学校审查和签名边界；课程格式变化时所有课程都要重新构建。

**用指引文字或预设列表过滤来限制。** 模型或其他调用方可以绕过。阻止必须由执行的服务完成。

**把锁定做成函数策略（回调注册）。** 恢复的会话在策略重新注册之前存在空窗，客户端也无法读取锁定状态。作为会话事件时，恢复、压缩和子会话读取同一份记录。

**literacy 直接调用 moran.school HTTP。** 没有服务器就无法端到端测试教师到学生的流程，也无法制作 keyless 快照。

## Consequences

学校只需审查文件，课程格式随单个插件的版本变化。三种锁定事件和准入策略是核心的新扩展点，其他功能也可使用。代价是子代理不继承锁定（见各 README 的 Known Limitations），课程格式无法表达的行为需要修订插件；修改班级服务契约时必须同时修改两个提供者。
