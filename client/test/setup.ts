import "@testing-library/jest-dom";
import { vi } from "vitest";
import React from "react";

type LinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  children: React.ReactNode;
  to: string;
};

// Mock React Router
vi.mock("react-router-dom", () => ({
  Link: ({ children, to, ...props }: LinkProps) =>
    React.createElement("a", { href: to, ...props }, children),
  useLocation: () => ({ state: null }),
  useNavigate: () => vi.fn(),
}));

// Mock Auth context
vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({
    login: vi.fn(),
    registerUser: vi.fn(),
    logout: vi.fn(),
    user: null,
    isLoading: false,
  }),
}));

// Mock API
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error {
    fields?: Record<string, string[]>;
    details?: { errorCode?: string };
    statusCode?: number;

    constructor(
      message: string,
      options?: {
        fields?: Record<string, string[]>;
        details?: { errorCode?: string };
        statusCode?: number;
      }
    ) {
      super(message);
      this.name = "ApiError";
      this.fields = options?.fields;
      this.details = options?.details;
      this.statusCode = options?.statusCode;
    }
  },
  createTicketRequest: vi.fn(),
  deleteTicketRequest: vi.fn(),
  listTicketsRequest: vi.fn(),
  updateTicketRequest: vi.fn(),
  breakdownTaskRequest: vi.fn(),
  createTicketsBulkRequest: vi.fn(),
}));

// Mock Socket
vi.mock("@/lib/socket", () => ({
  ensureSocketConnection: vi.fn(),
  joinProjectRoom: vi.fn(),
  leaveProjectRoom: vi.fn(),
}));

// Mock DnD Kit
vi.mock("@dnd-kit/core", () => ({
  DndContext: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  PointerSensor: vi.fn(),
  closestCenter: vi.fn(),
  useDraggable: vi.fn(() => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
  })),
  useDroppable: vi.fn(() => ({
    isOver: false,
    setNodeRef: vi.fn(),
  })),
  useSensor: vi.fn(),
  useSensors: vi.fn(),
}));

// Mock React Query
vi.mock("@tanstack/react-query", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(),
  useQueryClient: vi.fn(() => ({
    invalidateQueries: vi.fn(),
    refetchQueries: vi.fn(),
  })),
}));

// Global test setup
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});
