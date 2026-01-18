// background.js
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "FETCH_OPENAI") {
        (async () => {
            try {
                const response = await fetch("https://api.openai.com/v1/chat/completions", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${request.apiKey}`
                    },
                    body: JSON.stringify({
                        model: "gpt-4o-mini",
                        messages: [
                            {
                                role: "system",
                                content: "You are a specialized assistant for filling out JSON forms. \n" +
                                    "Input: A detailed 'User Profile' and a list of 'Form Questions'.\n" +
                                    "Output: A JSON object where keys are the specific Question IDs provided and values are the answers derived from the profile.\n" +
                                    "Rules:\n" +
                                    "1. Return ONLY valid JSON. No markdown ticks.\n" +
                                    "2. If a question is 'radio' or 'checkbox', the answer MUST BE AN EXACT STRING MATCH to one of the provided options. If multiple checkboxes, return a list of strings.\n" +
                                    "3. If the answer is not in the profile, return '[MANUAL_REVIEW]'.\n" +
                                    "4. Optimize for brevity and accuracy."
                            },
                            {
                                role: "user",
                                content: `USER PROFILE:\n${request.profile}\n\nFORM QUESTIONS:\n${JSON.stringify(request.questions, null, 2)}`
                            }
                        ],
                        response_format: { type: "json_object" }
                    })
                });

                if (!response.ok) {
                    throw new Error(`OpenAI API Error: ${response.statusText}`);
                }

                const data = await response.json();
                const content = data.choices[0].message.content;
                sendResponse({ success: true, data: JSON.parse(content) });

            } catch (error) {
                console.error("Background Fetch Error:", error);
                sendResponse({ success: false, error: error.message });
            }
        })();
        return true;
    }
});
