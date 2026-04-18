/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.warn("GEMINI_API_KEY is not defined. AI features will not work.");
}

export const ai = new GoogleGenAI({ apiKey: apiKey || "" });

export async function generateInterviewFeedback(
  category: string,
  question: string,
  userAnswer: string,
  userCode?: string
) {
  const model = "gemini-3-flash-preview";
  const prompt = `
    You are an expert interview coach at a top tech company.
    Evaluate the following interview response for a ${category} interview.
    
    Question: ${question}
    User Answer: ${userAnswer}
    ${userCode ? `User Code: \n${userCode}` : ''}
    
    Provide constructive feedback including:
    1. Key strengths.
    2. Areas for improvement (e.g., edge cases, time complexity, clarity).
    3. A suggested optimized answer or correction.
    4. A estimated score out of 10.
    
    Format the response as JSON with keys: "feedback" (markdown string), "score" (number), "strengths" (array), "weaknesses" (array).
  `;

  try {
    const result = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
      }
    });
    
    return JSON.parse(result.text || '{}');
  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
}

export async function generateNextInterviewQuestion(
  topic: string,
  difficulty: string,
  history: string[]
) {
  const model = "gemini-3-flash-preview";
  const prompt = `
    Generate a ${difficulty} difficulty interview question for the topic: ${topic}.
    Avoid these previously asked questions: ${history.join(', ')}.
    
    Return a JSON object with:
    - title: String
    - content: String (markdown supported)
    - hint: String
    - starterCode: String (if applicable)
    - expectedOutput: String
  `;

  try {
    const result = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
      }
    });
    
    return JSON.parse(result.text || '{}');
  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
}
