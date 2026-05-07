import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginPage } from "@/pages/LoginPage";
import { ApiError } from "@/lib/api";

// Mock the auth hook
const mockLogin = vi.fn();
const mockRegisterUser = vi.fn();
vi.mock("@/auth/useAuth", () => ({
  useAuth: () => ({
    login: mockLogin,
    registerUser: mockRegisterUser,
    logout: vi.fn(),
    user: null,
    isLoading: false,
  }),
}));

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders login form elements", () => {
    render(<LoginPage />);

    expect(
      screen.getByRole("heading", { name: /log in/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /log in/i })).toBeInTheDocument();
    expect(screen.getByText("Need an account?")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /register/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /register/i })).toBeInTheDocument();
  });

  it("switches to registration from the login page", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(screen.getByRole("button", { name: /register/i }));

    expect(
      screen.getByRole("heading", { name: /register/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create account/i })
    ).toBeInTheDocument();
    expect(screen.getByText("Already registered?")).toBeInTheDocument();
  });

  it("shows validation errors for empty fields", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Try to submit without filling fields
    await user.click(submitButton);

    // Should show validation errors
    await waitFor(() => {
      expect(screen.getByText("Email is required.")).toBeInTheDocument();
      expect(screen.getByText("Password is required.")).toBeInTheDocument();
    });
  });

  it("shows validation error for invalid email format", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);
    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Enter invalid email
    await user.type(emailInput, "invalid-email");
    await user.click(submitButton);

    // Should show email validation error
    await waitFor(() => {
      expect(
        screen.getByText("Enter a valid email address.")
      ).toBeInTheDocument();
    });
  });

  it("shows validation error for invalid email on blur", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);

    // Enter invalid email and blur
    await user.type(emailInput, "invalid-email");
    await user.tab(); // Blur the input

    // Should show email validation error
    await waitFor(() => {
      expect(
        screen.getByText("Enter a valid email address.")
      ).toBeInTheDocument();
    });
  });

  it("clears email validation error when valid email is entered", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);

    // Enter invalid email first
    await user.type(emailInput, "invalid-email");
    await user.tab(); // Blur to trigger validation

    await waitFor(() => {
      expect(
        screen.getByText("Enter a valid email address.")
      ).toBeInTheDocument();
    });

    // Clear and enter valid email
    await user.clear(emailInput);
    await user.type(emailInput, "valid@example.com");
    await user.tab(); // Blur to trigger validation

    await waitFor(() => {
      expect(
        screen.queryByText("Enter a valid email address.")
      ).not.toBeInTheDocument();
    });
  });

  it("submits form with valid credentials", async () => {
    const user = userEvent.setup();
    mockLogin.mockResolvedValue(undefined);

    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Fill in valid credentials
    await user.type(emailInput, "test@example.com");
    await user.type(passwordInput, "password123");
    await user.click(submitButton);

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: "test@example.com",
        password: "password123",
      });
    });
  });

  it("shows server error when login fails", async () => {
    const user = userEvent.setup();
    const errorMessage = "Invalid credentials";
    mockLogin.mockRejectedValue(new ApiError(errorMessage));

    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Fill in credentials and submit
    await user.type(emailInput, "test@example.com");
    await user.type(passwordInput, "wrongpassword");
    await user.click(submitButton);

    // Should show server error
    await waitFor(() => {
      expect(screen.getByText(errorMessage)).toBeInTheDocument();
    });
  });

  it("shows generic error when login fails with non-API error", async () => {
    const user = userEvent.setup();
    mockLogin.mockRejectedValue(new Error("Network error"));

    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Fill in credentials and submit
    await user.type(emailInput, "test@example.com");
    await user.type(passwordInput, "password123");
    await user.click(submitButton);

    // Should show generic error
    await waitFor(() => {
      expect(screen.getByText("Unable to log in.")).toBeInTheDocument();
    });
  });

  it("keeps server error visible while editing after a failed login", async () => {
    const user = userEvent.setup();
    mockLogin.mockRejectedValue(new ApiError("Invalid credentials"));

    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Trigger server error
    await user.type(emailInput, "test@example.com");
    await user.type(passwordInput, "wrongpassword");
    await user.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText("Invalid credentials")).toBeInTheDocument();
    });

    // Start typing in email field
    await user.clear(emailInput);
    await user.type(emailInput, "new");

    expect(screen.getByText("Invalid credentials")).toBeInTheDocument();
    expect(
      screen.getByText("Enter a valid email address.")
    ).toBeInTheDocument();
  });

  it("shows loading state during submission", async () => {
    const user = userEvent.setup();
    mockLogin.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 1000))
    );

    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Fill in credentials and submit
    await user.type(emailInput, "test@example.com");
    await user.type(passwordInput, "password123");
    await user.click(submitButton);

    // Should show loading state
    expect(
      screen.getByRole("button", { name: /logging in/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /logging in/i })).toBeDisabled();
  });

  it("trims email before submission", async () => {
    const user = userEvent.setup();
    mockLogin.mockResolvedValue(undefined);

    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    const submitButton = screen.getByRole("button", { name: /log in/i });

    // Fill in email with spaces
    await user.type(emailInput, "  test@example.com  ");
    await user.type(passwordInput, "password123");
    await user.click(submitButton);

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: "test@example.com", // Should be trimmed
        password: "password123",
      });
    });
  });

  it("submits registration with valid account details", async () => {
    const user = userEvent.setup();
    mockRegisterUser.mockResolvedValue(undefined);

    render(<LoginPage />);

    await user.click(screen.getByRole("button", { name: /register/i }));
    await user.type(screen.getByLabelText(/name/i), "  Casey Example  ");
    await user.type(screen.getByLabelText(/email/i), "  casey@example.com  ");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(mockRegisterUser).toHaveBeenCalledWith({
        name: "Casey Example",
        email: "casey@example.com",
        password: "password123",
      });
    });
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it("validates required registration fields", async () => {
    const user = userEvent.setup();
    render(<LoginPage defaultMode="register" />);

    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByText("Name is required.")).toBeInTheDocument();
      expect(screen.getByText("Email is required.")).toBeInTheDocument();
      expect(screen.getByText("Password is required.")).toBeInTheDocument();
    });
  });

  it("shows the actual server error when registration fails", async () => {
    const user = userEvent.setup();
    mockRegisterUser.mockRejectedValue(
      new ApiError(
        "Database table does not exist. Run Prisma migrations against this database.",
        {
          details: { errorCode: "P2021" },
        }
      )
    );

    render(<LoginPage defaultMode="register" />);

    await user.type(screen.getByLabelText(/name/i), "Casey Example");
    await user.type(screen.getByLabelText(/email/i), "casey@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Database table does not exist. Run Prisma migrations against this database."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "The database schema is not ready yet. Run the Prisma migrations for this database."
        )
      ).toBeInTheDocument();
      expect(screen.getByText("P2021")).toBeInTheDocument();
    });
  });

  it("shows registration field errors returned by the server", async () => {
    const user = userEvent.setup();
    mockRegisterUser.mockRejectedValue(
      new ApiError("Invalid request body.", {
        details: { errorCode: "VALIDATION_ERROR" },
        fields: {
          email: ["email is required."],
          password: ["password is required."],
        },
      })
    );

    render(<LoginPage defaultMode="register" />);

    await user.type(screen.getByLabelText(/name/i), "Casey Example");
    await user.type(screen.getByLabelText(/email/i), "casey@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByText("VALIDATION_ERROR")).toBeInTheDocument();
      expect(screen.getByText("email: email is required.")).toBeInTheDocument();
      expect(
        screen.getByText("password: password is required.")
      ).toBeInTheDocument();
    });
  });
});
