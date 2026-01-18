// content.js
console.log("AutoForm Content Script Loaded");

// Listen for messages from Popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "START_SCRAPE") {
        handleFormFill(request.profile, request.apiKey);
        sendResponse({ status: "started" });
    }
});

async function handleFormFill(profile, apiKey) {
    const questions = scrapeQuestions();

    if (questions.length === 0) {
        alert("No questions found. Is this a Google Form?");
        return;
    }

    // Highlight processing
    questions.forEach(q => {
        const el = document.querySelector(`[data-q-id="${q.id}"]`);
        if (el) el.style.border = "2px solid yellow";
    });

    try {
        // Send to Background for OpenAI
        const response = await chrome.runtime.sendMessage({
            action: "FETCH_OPENAI",
            profile: profile,
            apiKey: apiKey,
            questions: questions
        });

        if (response.success) {
            fillForm(questions, response.data);
            alert("Form filled! Please review and submit.");
        } else {
            alert("Error from OpenAI: " + response.error);
        }

    } catch (e) {
        console.error(e);
        alert("Error during processing.");
    }
}

function scrapeQuestions() {
    const questions = [];
    // Google Forms usually uses role="listitem" for question cards
    const items = document.querySelectorAll('div[role="listitem"]');

    items.forEach((item, index) => {
        // Generate a temporary ID for tracking
        const qId = `q_${index}`;
        item.setAttribute('data-q-id', qId);

        // Try to find the title
        let title = "Unknown Question";
        // Google Forms titles are often in specific divs, e.g. role="heading" or specific classes
        // We look for the first non-empty text node or specific header
        const titleEl = item.querySelector('div[role="heading"], .M7eMe');
        if (titleEl) {
            title = titleEl.innerText;
        } else {
            // Fallback: grab all text and take the first line
            title = item.innerText.split('\n')[0];
        }

        // Determine type and options
        let type = "text"; // default
        let options = [];

        // Check for specific input indicators
        if (item.querySelector('div[role="radio"]')) {
            type = "radio";
            // Scrape options
            item.querySelectorAll('div[role="radio"]').forEach(opt => {
                options.push(opt.getAttribute('data-value'));
            });
        } else if (item.querySelector('div[role="checkbox"]')) {
            type = "checkbox";
            item.querySelectorAll('div[role="checkbox"]').forEach(opt => {
                options.push(opt.getAttribute('data-value')); // often in data-value attribute
            });
            // Fallback if data-value is missing, check aria-label or text
            if (options.some(o => !o)) {
                options = [];
                item.querySelectorAll('label').forEach(lbl => options.push(lbl.innerText));
            }
        } else if (item.querySelector('div[role="listbox"]')) {
            type = 'dropdown'; // Slightly harder, skipping complex dropdown scraping for MVP text/radio/check
        }

        questions.push({
            id: qId,
            text: title,
            type: type,
            options: options.length > 0 ? options : undefined
        });
    });

    return questions;
}

async function fillForm(questions, answers) {
    for (const q of questions) {
        const answer = answers[q.id];
        if (!answer || answer === "[MANUAL_REVIEW]") continue;

        const container = document.querySelector(`[data-q-id="${q.id}"]`);
        if (!container) continue;

        container.style.border = "2px solid green";

        if (q.type === 'text') {
            const input = container.querySelector('input[type="text"], textarea, input[type="email"], input[type="tel"]');
            if (input) {
                simulateTyping(input, answer);
            }
        } else if (q.type === 'radio') {
            // Find the radio button that matches the answer
            // Google Forms radios: div[role="radio"][data-value="Answer"]
            let radio = container.querySelector(`div[role="radio"][data-value="${CSS.escape(answer)}"]`);
            if (!radio) {
                // Try finding by label text
                const labels = Array.from(container.querySelectorAll('label'));
                const targetLabel = labels.find(l => l.innerText.trim() === answer);
                if (targetLabel) {
                    // The actual clickable is often a sibling or parent div with role radiogroup -> radio
                    // Actually usually the label has a 'for' or is inside the clickable container.
                    // In modern Google Forms, clicking the label usually works.
                    radio = targetLabel;
                }
            }

            if (radio) {
                radio.click();
            } else {
                console.warn(`Could not find radio option: ${answer}`);
                container.style.border = "2px solid orange";
            }
        } else if (q.type === 'checkbox') {
            const answerList = Array.isArray(answer) ? answer : [answer];
            answerList.forEach(ans => {
                let checkbox = container.querySelector(`div[role="checkbox"][data-value="${CSS.escape(ans)}"]`);
                if (!checkbox) {
                    const labels = Array.from(container.querySelectorAll('label'));
                    const targetLabel = labels.find(l => l.innerText.trim() === ans);
                    if (targetLabel) checkbox = targetLabel;
                }

                if (checkbox) {
                    // Check if not already checked (aria-checked)
                    const isChecked = checkbox.getAttribute('aria-checked') === 'true';
                    if (!isChecked) checkbox.click();
                }
            });
        }
    }
}

// Crucial: Simulating typing events
function simulateTyping(element, text) {
    element.focus();
    element.value = text;

    // Dispatch events to trigger internal listeners (React/Angular/etc)
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.dispatchEvent(new Event('blur', { bubbles: true }));
}
