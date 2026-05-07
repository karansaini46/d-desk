# Frontend Component Tests

This directory contains component tests for the frontend React application using Vitest and React Testing Library.

## Setup

### Dependencies

- **Vitest**: Modern test framework
- **React Testing Library**: Component testing utilities
- **jsdom**: DOM environment for testing
- **@testing-library/user-event**: User interaction simulation

### Test Configuration

- **Environment**: jsdom for browser-like testing
- **Setup File**: `test/setup.ts` with global mocks and configurations
- **Aliases**: `@` mapped to `src/` directory

## Test Files

### Component Tests

- `LoginForm.test.tsx` - Tests for the login form component
- `TicketCard.test.tsx` - Tests for the ticket card component
- `KanbanColumn.test.tsx` - Tests for the kanban column component

## Running Tests

### All Tests

```bash
pnpm test
```

### Watch Mode

```bash
pnpm test --watch
```

### Single Run

```bash
pnpm test:run
```

### Test UI

```bash
pnpm test:ui
```

### Coverage Report

```bash
pnpm test:coverage
```

## Test Coverage

### LoginForm Component

- ✅ Form rendering and elements
- ✅ Email validation (required, format, blur)
- ✅ Password validation (required)
- ✅ Form submission with valid data
- ✅ Server error handling
- ✅ Loading state during submission
- ✅ Email trimming before submission
- ✅ Error clearing on user input

### TicketCard Component

- ✅ Ticket title rendering
- ✅ Priority badge rendering (low, medium, high)
- ✅ Description rendering (when present/absent)
- ✅ Assignee name rendering
- ✅ Status title display
- ✅ Click and keyboard interactions
- ✅ Dragging state styling
- ✅ Accessibility attributes

### KanbanColumn Component

- ✅ Column title rendering
- ✅ Ticket count badge
- ✅ Empty state handling
- ✅ Multiple tickets rendering
- ✅ Different column statuses
- ✅ Drop zone styling (hover/default)
- ✅ Header and container structure
- ✅ Dynamic count updates

## Mocking Strategy

### Global Mocks (setup.ts)

- **React Router**: Navigation hooks and Link component
- **Auth Context**: Authentication state and methods
- **API Layer**: HTTP requests and error handling
- **Socket.io**: Real-time connections
- **DnD Kit**: Drag and drop functionality
- **React Query**: Data fetching and caching
- **Window.matchMedia**: Responsive design queries

### Component-Specific Mocks

- Each test file includes specific mocks for the component's dependencies
- Mocks are configured to provide realistic behavior while avoiding external dependencies

## Writing New Tests

### Test Structure

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ComponentToTest } from '@/components/ComponentToTest'

describe('ComponentToTest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should render correctly', () => {
    render(<ComponentToTest {...props} />)
    expect(screen.getByText('Expected Text')).toBeInTheDocument()
  })
})
```

### Best Practices

1. **User-centric testing**: Test from user perspective
2. **Behavior verification**: Focus on what users see and do
3. **Accessibility**: Include keyboard navigation and screen reader tests
4. **Error states**: Test error handling and validation
5. **Edge cases**: Test boundary conditions and empty states
6. **Mocking**: Mock external dependencies, not implementation details

### Test Naming

- Use descriptive test names that explain the behavior
- Follow "should [expected behavior] when [condition]" pattern
- Group related tests in describe blocks

## CI/CD Integration

The frontend tests are configured to run in CI/CD pipelines:

- Automatic test execution on pull requests
- Coverage reporting for quality metrics
- Parallel execution for faster feedback

## Troubleshooting

### Common Issues

1. **Import errors**: Check alias configuration in vitest.config.ts
2. **Mock failures**: Verify mock setup in test/setup.ts
3. **Async tests**: Use proper async/await and waitFor utilities
4. **React warnings**: Ensure proper cleanup and unmounting

### Debugging

- Use `screen.debug()` to inspect rendered output
- Use `vi.fn()` to track function calls
- Use `console.log` for temporary debugging in tests
- Check test coverage reports for untested code

## Resources

- [Vitest Documentation](https://vitest.dev/)
- [React Testing Library Docs](https://testing-library.com/docs/react-testing-library/intro)
- [User Event Documentation](https://testing-library.com/docs/user-event/intro)
