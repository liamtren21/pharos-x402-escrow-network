import type { CSSProperties } from "react";

type BackdropNode = {
  id: string;
  x: string;
  y: string;
  size: string;
  delay: string;
};

const TOPOLOGY_NODES: BackdropNode[] = [
  { id: "n1", x: "8%", y: "12%", size: "0.9rem", delay: "-1.2s" },
  { id: "n2", x: "22%", y: "28%", size: "0.75rem", delay: "-2.6s" },
  { id: "n3", x: "36%", y: "16%", size: "1rem", delay: "-0.8s" },
  { id: "n4", x: "48%", y: "34%", size: "0.8rem", delay: "-3.1s" },
  { id: "n5", x: "63%", y: "18%", size: "0.95rem", delay: "-1.7s" },
  { id: "n6", x: "74%", y: "39%", size: "0.7rem", delay: "-2.2s" },
  { id: "n7", x: "87%", y: "24%", size: "0.85rem", delay: "-0.4s" },
  { id: "n8", x: "14%", y: "62%", size: "0.85rem", delay: "-2.9s" },
  { id: "n9", x: "31%", y: "72%", size: "0.7rem", delay: "-1.5s" },
  { id: "n10", x: "54%", y: "68%", size: "1.05rem", delay: "-3.4s" },
  { id: "n11", x: "71%", y: "79%", size: "0.8rem", delay: "-0.9s" },
  { id: "n12", x: "89%", y: "66%", size: "0.9rem", delay: "-2.1s" },
];

function nodeStyle(node: BackdropNode): CSSProperties {
  return {
    left: node.x,
    top: node.y,
    width: node.size,
    height: node.size,
    animationDelay: node.delay,
  };
}

export function NetworkBackdrop() {
  return (
    <div className="network-backdrop" aria-hidden="true">
      <div className="network-backdrop-grid" />
      <svg
        className="network-topology"
        viewBox="0 0 1000 700"
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden="true"
      >
        <path
          className="topology-path"
          d="M80 110C160 165 205 230 280 245C350 260 410 175 480 180C560 185 620 260 710 255C805 250 850 165 920 150"
        />
        <path
          className="topology-path topology-path-secondary"
          d="M140 470C215 420 265 380 340 400C420 420 470 520 545 530C625 540 700 470 770 485C835 500 875 550 935 575"
        />
        <path
          className="topology-path topology-path-tertiary"
          d="M220 170C260 280 310 360 420 395C530 430 635 355 705 290"
        />
      </svg>
      {TOPOLOGY_NODES.map((node) => (
        <span
          key={node.id}
          className="topology-node"
          style={nodeStyle(node)}
        />
      ))}
      <div className="network-orbit network-orbit-a" />
      <div className="network-orbit network-orbit-b" />
      <div className="network-signal network-signal-a" />
      <div className="network-signal network-signal-b" />
    </div>
  );
}
