# Loan Risk Assessment

A machine learning project that estimates the probability that a loan applicant will default, served through a FastAPI backend and a small web interface.

An applicant enters a few details (income, loan amount, home ownership, credit history and so on). The model returns a **default probability**, a **High Risk / Low Risk** flag, and the interface shows the result on a dial with approve, manual review and reject bands.

## How it works

1. **Data:** about 32,500 historical loans, each labelled as defaulted or repaid (about 22% defaulted).
2. **Model:** a tuned XGBoost classifier inside a scikit-learn pipeline, with probabilities calibrated so that a score of 0.30 means roughly a 30% chance of default.
3. **Decision:** the probability is compared with a threshold (0.44) chosen to maximise F1 on training data. The interface also shows three illustrative bands: approve below 30%, manual review from 30% to 70%, reject above 70%.
4. **Serving:** `main.py` loads the saved model, validates the input, and exposes a `/predict` endpoint. The `static/` folder holds the web interface.

## Features used

Only information an applicant actually knows when applying:

| Feature | Meaning |
|---|---|
| `person_age` | Age in years |
| `person_income` | Annual income |
| `person_home_ownership` | Rent, mortgage, own or other |
| `person_emp_length` | Years of employment (optional) |
| `loan_intent` | Purpose of the loan |
| `loan_amnt` | Loan amount |
| `loan_percent_income` | Loan amount divided by income (computed by the API) |
| `cb_person_default_on_file` | Whether the applicant has a past default on record |
| `cb_person_cred_hist_length` | Length of credit history in years |

**Excluded on purpose:** `loan_grade` and `loan_int_rate`. Both are assigned by the lender after it assesses the applicant, so they would not exist at application time. They also carry the lender's own risk judgment, which makes scores look better than they would be for a real applicant. An earlier version that included them scored higher (F1 around 0.84), but it could not be used for the applicant-facing tool.

## Method

- **Cleaning:** removed duplicate rows, ages outside 18 to 100, and employment lengths above 60 years or above the person's age.
- **Split:** 80% train and 20% test, stratified on the target (random state 42). The test set has 6,305 applicants, of whom 1,362 defaulted.
- **Preprocessing:** median imputation for numeric columns, constant imputation and one-hot encoding for categorical columns, all inside the pipeline so nothing leaks from the test set.
- **Class imbalance:** `scale_pos_weight` for XGBoost and `class_weight="balanced"` for the logistic regression baseline.
- **Baseline:** logistic regression with scaling.
- **Tuning:** `RandomizedSearchCV` with 150 candidates and 5-fold stratified cross-validation, optimising PR-AUC.
- **Calibration:** `CalibratedClassifierCV` with sigmoid (Platt) scaling.
- **Threshold:** chosen on out-of-fold predictions from the training data, then evaluated once on the test set, so the test numbers are not inflated by threshold selection.
- **Explainability:** SHAP waterfall and summary plots in the notebook.

## Results (test set)

Ranking quality, with a random-guessing PR-AUC of 0.216 (the default rate):

| Model | ROC-AUC | PR-AUC |
|---|---|---|
| Logistic regression (baseline) | 0.812 | 0.616 |
| **XGBoost (tuned and calibrated)** | **0.907** | **0.822** |

XGBoost at the chosen threshold of 0.44:

| Accuracy | Precision | Recall | F1 |
|---|---|---|---|
| 0.883 | 0.757 | 0.673 | 0.712 |

In practice, the model catches about two thirds of the real defaulters, and about three out of four applicants it flags do default.

## Project structure

```
.
├── Credit_Risk.ipynb               # EDA, modelling, tuning, calibration, SHAP
├── credit_risk_dataset.csv         # training data
├── credit_risk_model_v2.pkl        # saved calibrated pipeline
├── credit_risk_threshold_v2.pkl    # saved decision threshold
├── main.py                         # FastAPI app
├── requirements.txt
└── static/
    ├── index.html
    ├── style.css
    └── script.js
```

## Run locally

Requires Python 3 (developed on 3.14). From the project folder:

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload
```

Then open:

- `http://127.0.0.1:8000/` for the web interface
- `http://127.0.0.1:8000/docs` for the interactive API documentation

Use the same scikit-learn and XGBoost versions listed in `requirements.txt`. The saved model is a pickle, so a different version may fail to load or give different results.

## API

`POST /predict`

```json
{
  "person_age": 30,
  "person_income": 85000,
  "person_home_ownership": "MORTGAGE",
  "person_emp_length": 5,
  "loan_intent": "EDUCATION",
  "loan_amnt": 20000,
  "cb_person_default_on_file": "N",
  "cb_person_cred_hist_length": 6
}
```

Response (values are illustrative):

```json
{
  "default_probability": 0.12,
  "default_prediction": 0,
  "threshold": 0.4423,
  "result": "Low Risk"
}
```

Allowed values: `person_home_ownership` is one of `RENT`, `MORTGAGE`, `OWN`, `OTHER`; `loan_intent` is one of `PERSONAL`, `EDUCATION`, `MEDICAL`, `VENTURE`, `HOMEIMPROVEMENT`, `DEBTCONSOLIDATION`; `cb_person_default_on_file` is `Y` or `N`. `person_emp_length` may be omitted.

## Limitations

- **Limited information:** the data has no credit score, no repayment history and no debt-to-income ratio. Models like this are usually limited by the available information more than by the algorithm.
- **Narrow population:** the borrowers are mostly young (median age about 26) with short credit histories. Predictions for older applicants or people with long histories are less reliable.
- **Value ranges:** loans in the data go up to 35,000 and incomes are mostly below a few hundred thousand. Inputs far outside those ranges are extrapolation and should not be trusted.
- **Self-reported inputs:** the web form relies on the applicant to report any past default and the length of their credit history. A real lender would take these from a credit bureau.
- **Sensitive feature:** `person_age` is a legally sensitive attribute in lending in many places. A fairness audit and a test without age are still to do.
- **Illustrative bands:** the 30% and 70% bands are placeholders. A real lender would set them from the costs of approving a loan that defaults versus rejecting one that would have been repaid.
- **No time dimension:** the data has no dates, so it cannot be checked for drift or validated over time.
- **Not for real decisions:** this is a learning and portfolio project, not a system for approving or rejecting actual loans.

## Possible next steps

- Fairness analysis across age groups and a version trained without `person_age`.
- Choose the threshold and bands from explicit cost estimates.
- Add richer features if available (credit score, debt-to-income, repayment history).
- Containerise the app and deploy it.

## Security note

The model files are Python pickles. Only load pickle files you created or trust, because loading one can run arbitrary code.
