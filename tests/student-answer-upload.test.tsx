import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentAssignmentDetail } from '../src/pages/student'
import { DEMO_PASSWORD, useStore } from '../src/lib/store'

vi.mock('../src/components/pdf-preview', () => ({ PdfPreview: () => null }))

const assignmentId = 'upload-test'

function openAssignment() {
  return render(
    <MemoryRouter initialEntries={[`/student/assignments/${assignmentId}`]}>
      <Routes>
        <Route path="/student/assignments/:id" element={<StudentAssignmentDetail />} />
        <Route path="/student/submissions" element={<h1>My submissions</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  const store = useStore.getState()
  store.resetDemo()
  store.login('aarav@demo.focused.ai', DEMO_PASSWORD)
  useStore.setState((state) => ({
    assignments: [...state.assignments, {
      ...state.assignments.find((assignment) => assignment.id === 'a_quad')!,
      id: assignmentId,
      dueAt: new Date(Date.now() + 86400000).toISOString(),
    }],
  }))
})

afterEach(cleanup)

describe('student answer uploads', () => {
  it.each([
    { name: 'answer.txt', type: 'text/plain', contents: 'My answer' },
    { name: 'answer.png', type: 'image/png', contents: 'photo bytes' },
  ])('submits $name without a text response', async ({ name, type, contents }) => {
    const { container } = openAssignment()
    let input = screen.getByLabelText('Upload answer files or photos')
    if (type.startsWith('image/')) {
      input = container.querySelector<HTMLInputElement>('input[capture="environment"]')!
      const openCamera = vi.spyOn(input, 'click').mockImplementation(() => {})
      fireEvent.click(screen.getByRole('button', { name: 'Take a photo' }))
      expect(openCamera).toHaveBeenCalledOnce()
      openCamera.mockRestore()
    }
    fireEvent.change(input, { target: { files: [new File([contents], name, { type })] } })
    await screen.findByRole('button', { name: `Remove ${name}` })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    await screen.findByRole('heading', { name: 'My submissions' })

    const submission = useStore.getState().submissions.find((item) => item.assignmentId === assignmentId)
    expect(submission).toMatchObject({
      text: '',
      files: [{ name, type, size: contents.length, dataUrl: `data:${type};base64,${btoa(contents)}` }],
    })
  })

  it('keeps an oversized document out of the submission', async () => {
    openAssignment()
    const bigFile = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('Upload answer files or photos'), { target: { files: [bigFile] } })
    expect((await screen.findByRole('alert')).textContent).toContain('2 MB or smaller')
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(screen.getByRole('alert').textContent).toContain('attach a file or photo')
    expect(useStore.getState().submissions.some((item) => item.assignmentId === assignmentId)).toBe(false)
  })
})
