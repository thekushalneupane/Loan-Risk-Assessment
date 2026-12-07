import numpy as np
import pandas as pd
from fastapi import FastAPI
from pydantic import BaseModel,Field
from typing import Literal, Optional
import joblib
from contextlib import asynccontextmanager
from fastapi.staticfiles import StaticFiles

ml_model = {}

@asynccontextmanager
async def lifespan(app: FastAPI):
    ml_model['model'] = joblib.load('credit_risk_model_v2.pkl')
    ml_model['threshold'] = joblib.load('credit_risk_threshold_v2.pkl')

    yield

    ml_model.clear()

app = FastAPI(lifespan = lifespan)


#define the input data model
class LoanApplication(BaseModel):
    person_age: int = Field(ge=18, le=100)
    person_income: float = Field(gt=0)
    person_home_ownership: Literal["RENT", "MORTGAGE", "OWN", "OTHER"]
    person_emp_length: Optional[float] = Field(default=None, ge=0, le=60)
    loan_intent: Literal["PERSONAL", "EDUCATION", "MEDICAL", "VENTURE",
                         "HOMEIMPROVEMENT", "DEBTCONSOLIDATION"]
    loan_grade: Literal["A", "B", "C", "D", "E", "F", "G"]
    loan_amnt: float = Field(gt=0)
    loan_int_rate: Optional[float] = Field(default=None, ge=0, le=100)
    cb_person_default_on_file: Literal["Y", "N"]
    cb_person_cred_hist_length: int = Field(ge=0)


@app.post("/predict")
def predict(data: LoanApplication):
    row = data.model_dump()
    row["loan_percent_income"] = row["loan_amnt"] / row["person_income"]
    for col in ("person_emp_length", "loan_int_rate"):
        if row[col] is None:
            row[col] = np.nan

    probability = float(ml_model["model"].predict_proba(pd.DataFrame([row]))[:, 1][0])
    prediction = 1 if probability >= ml_model["threshold"] else 0

    return {
        "default_probability": probability,
        "default_prediction": prediction,
        "threshold": ml_model["threshold"],
        "result": "High Risk" if prediction == 1 else "Low Risk",
    }

app.mount("/", StaticFiles(directory="static", html=True), name="static")