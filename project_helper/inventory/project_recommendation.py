from pathlib import Path

import pandas as pd
from keyword_knowledge import keyword_info
from component_roles import component_roles   # 🔥 IMPORTANT

BASE_DIR = Path(__file__).resolve().parents[2]

# Load dataset
data = pd.read_csv(BASE_DIR / "proj_explain" / "projects_dataset.csv")

# 🎯 COMPONENT RECOMMENDATION (UPDATED)
def recommend_components(project_input):
    project_input = project_input.lower()

    best_match = None
    max_score = 0

    for _, row in data.iterrows():
        project_name = row["project"].lower()

        # keyword matching score
        score = sum(word in project_input for word in project_name.split())

        if score > max_score:
            max_score = score
            best_match = row["components"]

    if best_match:
        components = best_match.split(",")

        result = []

        for comp in components:
            comp = comp.strip()

            # 🔥 get role for each component
            role = component_roles.get(comp, "Used in the project")

            result.append({
                "component": comp,
                "role": role
            })

        return result

    # fallback
    default_components = ["arduino", "breadboard", "jumper wire"]

    return [
        {"component": comp, "role": "Basic component used in most projects"}
        for comp in default_components
    ]


# 🎯 PROJECT DESCRIPTION (DYNAMIC)
def generate_project_description(project_name, components):
    words = project_name.lower().split()

    explanations = []

    for word in words:
        if word in keyword_info:
            explanations.append(keyword_info[word])

    if explanations:
        return "This project " + ", ".join(explanations) + "."

    # fallback
    return f"This project uses components like {', '.join(components[:3])} to build an IoT system."
def generate_project_steps(project_name, components):
    project_name = project_name.lower()

    steps = []

    # 🔹 COMMON STEP
    steps.append("Connect all components to Arduino or controller")

    # 🔹 BASED ON PROJECT TYPE
    if "irrigation" in project_name:
        steps.append("Connect soil moisture sensor to Arduino")
        steps.append("Connect relay module to water pump")
        steps.append("Write code to monitor soil moisture")
        steps.append("Turn ON pump when soil is dry")

    elif "robot" in project_name:
        steps.append("Connect motors using motor driver")
        steps.append("Attach sensors for obstacle or line detection")
        steps.append("Write code to control movement")
        steps.append("Test robot movement and adjust logic")

    elif "security" in project_name or "alarm" in project_name:
        steps.append("Connect PIR or sensors to Arduino")
        steps.append("Connect buzzer or alarm system")
        steps.append("Write code to detect motion")
        steps.append("Trigger alarm when motion detected")

    elif "monitoring" in project_name:
        steps.append("Connect sensors to Arduino")
        steps.append("Collect data from sensors")
        steps.append("Display data on LCD or send to app")

    # 🔹 GENERIC (WORKS FOR ANY PROJECT)
    else:
        steps.append("Connect sensors and modules to Arduino")
        steps.append("Write code to read input from sensors")
        steps.append("Process data and control output devices")
        steps.append("Test the system and debug errors")

    return steps