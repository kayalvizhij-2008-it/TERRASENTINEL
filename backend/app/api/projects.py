"""Saved monitoring projects."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.entities import AreaOfInterest, EnvironmentalAnalysis, MonitoringProject
from app.schemas.requests import ProjectIn
from app.utils.geo import GeometryError, normalize_aoi

router = APIRouter(prefix="/api/projects", tags=["projects"])


def _serialize(project: MonitoringProject, analyses: list[EnvironmentalAnalysis] | None = None) -> dict:
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "location_name": project.location_name,
        "center": {"lat": project.center_lat, "lon": project.center_lon},
        "bbox": project.bbox,
        "area_km2": project.area_km2,
        "monitoring_start": project.monitoring_start,
        "monitoring_end": project.monitoring_end,
        "status": project.status,
        "created_at": project.created_at.isoformat() if project.created_at else None,
        "analyses": [
            {
                "id": a.id,
                "date_before": a.date_before,
                "date_after": a.date_after,
                "indices": a.indices,
                "valid_pixel_percent": a.valid_pixel_percent,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in (analyses or [])
        ],
    }


@router.get("")
async def list_projects(db: Session = Depends(get_db)):
    rows = db.query(MonitoringProject).order_by(MonitoringProject.created_at.desc()).all()
    return {"count": len(rows), "projects": [_serialize(row) for row in rows]}


@router.post("", status_code=201)
async def create_project(body: ProjectIn, db: Session = Depends(get_db)):
    try:
        aoi = normalize_aoi(body.aoi.model_dump(exclude_none=True))
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    project = MonitoringProject(
        name=body.name,
        description=body.description,
        location_name=aoi["label"],
        center_lat=aoi["center"][1],
        center_lon=aoi["center"][0],
        bbox=aoi["bbox"],
        area_km2=aoi["area_km2"],
        monitoring_start=body.monitoring_start.isoformat() if body.monitoring_start else None,
        monitoring_end=body.monitoring_end.isoformat() if body.monitoring_end else None,
    )
    db.add(project)
    db.flush()
    db.add(
        AreaOfInterest(
            project_id=project.id,
            name=aoi["label"],
            geometry=aoi["geometry"],
            bbox=aoi["bbox"],
            centroid_lat=aoi["center"][1],
            centroid_lon=aoi["center"][0],
            area_km2=aoi["area_km2"],
        )
    )
    db.commit()
    db.refresh(project)
    return _serialize(project)


@router.get("/{project_id}")
async def get_project(project_id: int, db: Session = Depends(get_db)):
    project = db.get(MonitoringProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    analyses = (
        db.query(EnvironmentalAnalysis)
        .filter(EnvironmentalAnalysis.project_id == project_id)
        .order_by(EnvironmentalAnalysis.created_at.desc())
        .all()
    )
    payload = _serialize(project, analyses)
    payload["aoi"] = [
        {
            "name": area.name,
            "geometry": area.geometry,
            "bbox": area.bbox,
            "area_km2": area.area_km2,
        }
        for area in project.areas
    ]
    return payload


@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: int, db: Session = Depends(get_db)):
    project = db.get(MonitoringProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    db.delete(project)
    db.commit()
    return None
