-- jimmy's pick on 2026-12-22: GPT-6 Luna is the website model. A model saved in
-- Settings beats the code default, so a saved one is switched here. Changing
-- it back is one edit on the Settings page.
update app_settings
set value = 'openai/gpt-6-luna', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
where key = 'openrouter_model';
