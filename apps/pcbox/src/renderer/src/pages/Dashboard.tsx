import { StatusPill } from "@pcbox/ui";
import { useEffect, useState } from "react";
import { PageHeader } from "../components/PageHeader";
import { ToolCard } from "../components/ToolCard";
import type { ToolTab } from "../shell/AppShell";

export function Dashboard({ onOpen }: { onOpen: (tab: ToolTab) => void }) {
  const [readingReady, setReadingReady] = useState(false);
  const [transferReady, setTransferReady] = useState(false);

  useEffect(() => {
    void Promise.all([window.pcbox.reading.snapshot(), window.pcbox.transfer.bootstrap()]).then(
      ([reading, transfer]) => {
        setReadingReady(Boolean(reading.health?.ready));
        setTransferReady(Boolean(transfer.address.baseUrl));
      },
    );
  }, []);

  return (
    <div className="page dashboard-page">
      <PageHeader
        eyebrow="PCBOX / LOCAL WORKBENCH"
        title="打开盒子，顺手开工。"
        detail="朗读、互传和以后每一个趁手工具，都在自己的工作位里运行。数据留在本机，能力按需打开。"
      />
      <section className="dashboard-command" aria-label="PCbox 状态">
        <div>
          <span className="command-index">01</span>
          <p>
            <strong>两个工具已装入</strong>
            <small>每个工具拥有独立状态、权限和数据目录</small>
          </p>
        </div>
        <span className="command-signal">
          <i /> 本地模式
        </span>
      </section>
      <section className="dashboard-grid" aria-label="已安装工具">
        <ToolCard
          tab="reading"
          title="AI朗读"
          label="LOCAL VOICE ENGINE"
          detail="新的原生工作台统一管理 IndexTTS2 引擎、音色、语速、缓存和手机阅读地址。"
          status={
            <StatusPill
              label={readingReady ? "模型就绪" : "服务待启动"}
              tone={readingReady ? "good" : "neutral"}
            />
          }
          onOpen={onOpen}
        />
        <ToolCard
          tab="transfer"
          title="手机互传助手"
          label="PRIVATE LAN HANDOFF"
          detail="同一 Wi-Fi 内互传文字、图片、视频与文档，并在软件里直接预览。"
          status={
            <StatusPill label={transferReady ? "手机可自动发现" : "服务启动中"} tone="good" />
          }
          onOpen={onOpen}
        />
        <article className="tool-card tool-card--future">
          <span className="future-plus">＋</span>
          <h2>下一个工具位</h2>
          <p>新增工具只需注册 Tab，不改变现有工具的数据与生命周期。</p>
        </article>
      </section>
      <section className="cabinet-note">
        <span>LOCAL</span>
        <p>
          <strong>你的内容不需要绕远路。</strong> 互传不经过云端；朗读模型与小说文本留在你的电脑上。
        </p>
      </section>
    </div>
  );
}
