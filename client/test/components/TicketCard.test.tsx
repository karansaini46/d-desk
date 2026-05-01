import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TicketCard } from '@/pages/BoardPage'

// Mock the DnD Kit hooks since TicketCard uses them
vi.mock('@dnd-kit/core', () => ({
  useDraggable: ({ id }: { id: string }) => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
  }),
}))

describe('TicketCard', () => {
  const mockOnOpen = vi.fn()
  const baseTicket = {
    id: 'ticket-1',
    title: 'Test Ticket Title',
    description: 'Test ticket description',
    status: 'todo' as const,
    priority: 'medium' as const,
    projectId: 'project-1',
    assignee: {
      id: 'user-1',
      name: 'John Doe',
      email: 'john@example.com',
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders ticket title', () => {
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    expect(screen.getByText('Test Ticket Title')).toBeInTheDocument()
  })

  it('renders priority badge', () => {
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    const priorityBadge = screen.getByText('medium')
    expect(priorityBadge).toBeInTheDocument()
    expect(priorityBadge).toHaveClass(
      'rounded-full',
      'border',
      'border-slate-700',
      'px-2',
      'py-1',
      'text-xs',
      'font-semibold',
      'uppercase',
      'text-slate-300'
    )
  })

  it('renders different priority levels', () => {
    const priorities = ['low', 'medium', 'high'] as const

    priorities.forEach((priority) => {
      const { unmount } = render(
        <TicketCard
          isDragging={false}
          onOpen={mockOnOpen}
          ticket={{ ...baseTicket, priority }}
        />
      )

      expect(screen.getByText(priority)).toBeInTheDocument()
      unmount()
    })
  })

  it('renders ticket description when provided', () => {
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    expect(screen.getByText('Test ticket description')).toBeInTheDocument()
  })

  it('does not render description when not provided', () => {
    const ticketWithoutDescription = { ...baseTicket, description: null }

    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={ticketWithoutDescription}
      />
    )

    expect(screen.queryByText('Test ticket description')).not.toBeInTheDocument()
  })

  it('renders assignee name when assigned', () => {
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    expect(screen.getByText('John Doe')).toBeInTheDocument()
  })

  it('renders "Unassigned" when no assignee', () => {
    const ticketWithoutAssignee = { ...baseTicket, assignee: null }

    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={ticketWithoutAssignee}
      />
    )

    expect(screen.getByText('Unassigned')).toBeInTheDocument()
  })

  it('renders status title', () => {
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    expect(screen.getByText('Todo')).toBeInTheDocument()
  })

  it('calls onOpen when clicked', async () => {
    const user = userEvent.setup()
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    const ticketCard = screen.getByRole('button')
    await user.click(ticketCard)

    expect(mockOnOpen).toHaveBeenCalledWith('ticket-1')
  })

  it('calls onOpen when Enter key is pressed', async () => {
    const user = userEvent.setup()
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    const ticketCard = screen.getByRole('button')
    ticketCard.focus()
    await user.keyboard('{Enter}')

    expect(mockOnOpen).toHaveBeenCalledWith('ticket-1')
  })

  it('calls onOpen when Space key is pressed', async () => {
    const user = userEvent.setup()
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    const ticketCard = screen.getByRole('button')
    ticketCard.focus()
    await user.keyboard('{ }')

    expect(mockOnOpen).toHaveBeenCalledWith('ticket-1')
  })

  it('applies dragging styles when isDragging is true', () => {
    render(
      <TicketCard
        isDragging={true}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    const ticketCard = screen.getByRole('button')
    expect(ticketCard).toHaveClass('z-10', 'opacity-80', 'ring-2', 'ring-teal-300')
  })

  it('does not apply dragging styles when isDragging is false', () => {
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    const ticketCard = screen.getByRole('button')
    expect(ticketCard).not.toHaveClass('z-10', 'opacity-80', 'ring-2', 'ring-teal-300')
  })

  it('has correct accessibility attributes', () => {
    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={baseTicket}
      />
    )

    const ticketCard = screen.getByRole('button')
    expect(ticketCard).toHaveAttribute('tabIndex', '0')
  })

  it('truncates long titles appropriately', () => {
    const longTitleTicket = {
      ...baseTicket,
      title: 'This is a very long ticket title that should be truncated with proper styling',
    }

    render(
      <TicketCard
        isDragging={false}
        onOpen={mockOnOpen}
        ticket={longTitleTicket}
      />
    )

    const titleElement = screen.getByText(longTitleTicket.title)
    expect(titleElement).toHaveClass('text-base', 'font-semibold', 'leading-snug', 'text-white')
  })

  it('handles different status titles', () => {
    const statuses = [
      { status: 'todo' as const, expectedTitle: 'Todo' },
      { status: 'in-progress' as const, expectedTitle: 'In Progress' },
      { status: 'done' as const, expectedTitle: 'Done' },
    ]

    statuses.forEach(({ status, expectedTitle }) => {
      const { unmount } = render(
        <TicketCard
          isDragging={false}
          onOpen={mockOnOpen}
          ticket={{ ...baseTicket, status }}
        />
      )

      expect(screen.getByText(expectedTitle)).toBeInTheDocument()
      unmount()
    })
  })
})
