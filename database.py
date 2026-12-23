from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, create_engine, inspect
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

Base = declarative_base()


class SuitabilityProfile(Base):
    __tablename__ = "suitability_profiles"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(32), unique=True, nullable=False)
    description = Column(String(255), nullable=False)
    target_rf_pct = Column(Integer, nullable=False)
    target_rv_pct = Column(Integer, nullable=False)

    portfolios = relationship("PortfolioRun", back_populates="profile")


class PortfolioRun(Base):
    __tablename__ = "portfolios"

    id = Column(Integer, primary_key=True, autoincrement=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    data_source = Column(String(32), nullable=False)
    risk_free_rate = Column(Float, nullable=False)
    expected_return = Column(Float, nullable=False)
    volatility = Column(Float, nullable=False)
    sharpe_ratio = Column(Float, nullable=False)
    benchmark_drawdown = Column(Float, nullable=False)
    benchmark_symbol = Column(String(16), nullable=True)
    profile_id = Column(Integer, ForeignKey("suitability_profiles.id"), nullable=False)

    profile = relationship("SuitabilityProfile", back_populates="portfolios")
    allocations = relationship(
        "PortfolioAllocation",
        back_populates="portfolio",
        cascade="all, delete-orphan",
    )


class PortfolioAllocation(Base):
    __tablename__ = "portfolio_allocations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    portfolio_id = Column(Integer, ForeignKey("portfolios.id"), nullable=False)
    ticker = Column(String(24), nullable=False)
    weight = Column(Float, nullable=False)

    portfolio = relationship("PortfolioRun", back_populates="allocations")


def get_session(db_path: Path = Path("wealthlens.db")):
    engine = create_engine(f"sqlite:///{db_path}", future=True)
    Base.metadata.create_all(engine)
    portfolio_columns = {column["name"] for column in inspect(engine).get_columns("portfolios")}
    if "benchmark_symbol" not in portfolio_columns:
        with engine.begin() as connection:
            connection.exec_driver_sql("ALTER TABLE portfolios ADD COLUMN benchmark_symbol VARCHAR(16)")
    SessionLocal = sessionmaker(bind=engine, future=True)
    session = SessionLocal()
    seed_profiles(session)
    return session


def seed_profiles(session) -> None:
    if session.query(SuitabilityProfile).count() > 0:
        return
    defaults = [
        SuitabilityProfile(
            name="Conservador",
            description="Baixa tolerância a risco; foco em preservação de capital e liquidez.",
            target_rf_pct=75,
            target_rv_pct=25,
        ),
        SuitabilityProfile(
            name="Moderado",
            description="Tolerância moderada; equilíbrio entre renda, proteção inflacionária e crescimento.",
            target_rf_pct=50,
            target_rv_pct=50,
        ),
        SuitabilityProfile(
            name="Arrojado",
            description="Alta tolerância a volatilidade; horizonte longo e foco em acumulação.",
            target_rf_pct=20,
            target_rv_pct=80,
        ),
    ]
    session.add_all(defaults)
    session.commit()
