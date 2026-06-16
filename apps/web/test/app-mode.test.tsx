// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../src/App.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("dashboard modes", () => {
  it("opens in wallet-free Live Demo mode and switches to Interactive", () => {
    const walletRequest = vi.fn();
    Object.defineProperty(window, "ethereum", {
      configurable: true,
      value: { request: walletRequest },
    });

    render(<App />);

    expect(screen.getByRole("heading", { name: "Agent identity" })).toBeTruthy();
    expect(walletRequest).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Interactive" }));
    expect(
      screen.getByRole("heading", { name: "Execute a real escrow lifecycle." }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect MetaMask" })).toBeTruthy();
    expect(walletRequest).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Live Demo" }));
    expect(screen.getByRole("heading", { name: "Agent identity" })).toBeTruthy();
  });
});
