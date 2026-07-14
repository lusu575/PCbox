import type { TransferBootstrap } from "../../../shared/desktopApi";

export function PairingPanel({ bootstrap }: { bootstrap?: TransferBootstrap | undefined }) {
  const url = bootstrap?.address.lanUrls[0] ?? "正在检测局域网…";
  return (
    <section className="pairing-panel">
      <div className="panel-kicker">
        <span className="pulse-dot" /> 手机box 可自动发现
      </div>
      <h2>无需输入地址或配对码</h2>
      <p>
        手机和电脑连接同一个路由器即可；电脑可以插网线，手机使用 Wi-Fi。打开手机box
        会自动搜索、连接并记住这台电脑。
      </p>
      <div className="copy-field">
        <span>
          <small>固定互传地址（仅供诊断）</small>
          <strong>{url}</strong>
        </span>
      </div>
      <div className="security-note">
        <span>●</span>
        <p>
          <strong>个人可信局域网模式</strong>
          <br />
          首次连接在后台自动完成，以后默认重连；手机端可随时“忘记设备”。
        </p>
      </div>
    </section>
  );
}
