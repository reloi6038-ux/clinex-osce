'use strict';

const mockGenAiState = { instances: [] };

jest.mock('@google/genai', () => {
  class GoogleGenAI {
    constructor(opts) {
      this.opts = opts;
      this.models = { generateContent: jest.fn() };
      mockGenAiState.instances.push(this);
    }
  }
  return {
    GoogleGenAI,
    Type: { OBJECT: 'OBJECT', ARRAY: 'ARRAY', STRING: 'STRING', NUMBER: 'NUMBER' }
  };
});

process.env.GEMINI_API_KEY = 'test-key';

const { assessStation, computeGrade } = require('../../services/assessmentService');

function getMockClient() {
  if (!mockGenAiState.instances.length) throw new Error('no GoogleGenAI instance yet');
  return mockGenAiState.instances[mockGenAiState.instances.length - 1];
}

describe('assessmentService', () => {
  test('computeGrade boundaries', () => {
    expect(computeGrade(100)).toBe('Excellent');
    expect(computeGrade(85)).toBe('Excellent');
    expect(computeGrade(84)).toBe('Proficient');
    expect(computeGrade(70)).toBe('Proficient');
    expect(computeGrade(69)).toBe('Developing');
    expect(computeGrade(55)).toBe('Developing');
    expect(computeGrade(54)).toBe('Needs Improvement');
    expect(computeGrade(40)).toBe('Needs Improvement');
    expect(computeGrade(39)).toBe('Unsatisfactory');
    expect(computeGrade(0)).toBe('Unsatisfactory');
  });

  test('assessStation normalizes Gemini response', async () => {
    const station = {
      title: 'Chest Pain',
      scenario: 'Pain in chest',
      patient: { Name: 'A' },
      vitals: {},
      tasks: ['Task 1', 'Task 2', 'Task 3']
    };

    await expect(
      assessStation({ specialty: 'Cardiology', station, answer: 'ans' })
    ).rejects.toThrow('Gemini returned an empty response.');

    const client = getMockClient();
    const fakePayload = {
      taskResults: [
        { task: 'Task 1', status: 'met', score: 90, comment: 'Good' },
        { task: 'Task 2', status: 'partial', score: 60, comment: 'Could improve' },
        { task: 'Task 3', status: 'missed', score: 30, comment: 'Omitted' }
      ],
      strengths: ['Clear structure'],
      missedPoints: ['Did not mention red flags'],
      recommendations: ['Review acute management'],
      summary: 'Reasonable attempt.'
    };
    client.models.generateContent.mockResolvedValueOnce({ text: JSON.stringify(fakePayload) });

    const result = await assessStation({ specialty: 'Cardiology', station, answer: 'My answer' });

    expect(result.score).toBe(60);
    expect(result.grade).toBe('Developing');
    expect(result.taskResults).toHaveLength(3);
    expect(result.taskResults[0].status).toBe('met');
    expect(result.taskResults[0].score).toBe(90);
    expect(result.taskResults[1].status).toBe('partial');
    expect(result.taskResults[2].status).toBe('missed');
    expect(result.strengths).toEqual(['Clear structure']);
    expect(result.missedPoints).toEqual(['Did not mention red flags']);
    expect(result.recommendations).toEqual(['Review acute management']);
    expect(result.summary).toBe('Reasonable attempt.');

    const calls = client.models.generateContent.mock.calls;
    const lastCall = calls[calls.length - 1][0];
    expect(lastCall.model).toBe(require('../../config').gemini.model);
    expect(lastCall.config.responseMimeType).toBe('application/json');
    expect(lastCall.contents).toContain('Task 1');
    expect(lastCall.contents).toContain('My answer');
  });

  test('assessStation rejects invalid JSON', async () => {
    const client = getMockClient();
    client.models.generateContent.mockResolvedValueOnce({ text: 'not-json{' });

    await expect(
      assessStation({ station: { title: 'X', tasks: ['t1'] }, answer: 'a' })
    ).rejects.toThrow('Gemini returned invalid JSON.');
  });

  test('assessStation rejects station without tasks', async () => {
    await expect(
      assessStation({ station: { title: 'X', tasks: [] }, answer: 'a' })
    ).rejects.toThrow('tasks');
  });

  test('status normalization falls back based on score', async () => {
    const client = getMockClient();
    client.models.generateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        taskResults: [{ task: 'T1', status: 'weird', score: 88, comment: 'ok' }],
        strengths: [], missedPoints: [], recommendations: [], summary: 's'
      })
    });
    const result = await assessStation({ station: { title: 'X', tasks: ['T1'] }, answer: 'a' });
    expect(result.taskResults[0].status).toBe('met');
  });
});
