using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;

namespace PH2
{
    /// <summary>Bakes a NavMesh for the new house at runtime (the original baked one belonged to the old layout).</summary>
    public static class PH2NavBaker
    {
        public static NavMeshData Data { get; private set; }

        public static bool Build(PH2Layout lay, Transform house, Transform props)
        {
            List<NavMeshBuildSource> sources = new List<NavMeshBuildSource>();
            int walls = 0, furniture = 0;
            if (house != null)
            {
                foreach (BoxCollider bc in house.GetComponentsInChildren<BoxCollider>())
                {
                    if (bc.isTrigger || bc.name == "Ceiling_Slab") continue;
                    Bounds b = bc.bounds;
                    NavMeshBuildSource s = new NavMeshBuildSource();
                    s.shape = NavMeshBuildSourceShape.Box;
                    s.transform = Matrix4x4.TRS(b.center, Quaternion.identity, Vector3.one);
                    s.size = b.size;
                    s.area = bc.name == "Floor_Slab" ? 0 : 1;
                    sources.Add(s);
                    walls++;
                }
            }
            if (props != null)
            {
                foreach (MeshRenderer r in props.GetComponentsInChildren<MeshRenderer>())
                {
                    if (!r.enabled || Skip(r.transform)) continue;
                    Bounds b = r.bounds;
                    if (b.size.y < 0.25f || b.min.y > lay.floorY + 1.6f) continue;
                    if (b.size.x * b.size.y * b.size.z < 0.004f) continue;
                    if (b.size.x > 12f || b.size.z > 12f) continue;
                    NavMeshBuildSource s = new NavMeshBuildSource();
                    s.shape = NavMeshBuildSourceShape.Box;
                    Vector3 size = b.size;
                    size.y = Mathf.Max(size.y, 0.5f);
                    s.transform = Matrix4x4.TRS(new Vector3(b.center.x, Mathf.Max(b.center.y, lay.floorY + size.y * 0.5f), b.center.z), Quaternion.identity, Vector3.one);
                    s.size = size;
                    s.area = 1;
                    sources.Add(s);
                    furniture++;
                }
            }
            NavMeshBuildSettings st = NavMesh.GetSettingsByID(0);
            st.agentRadius = 0.3f;
            st.agentHeight = 1.8f;
            st.agentClimb = 0.35f;
            st.agentSlope = 45f;
            st.overrideVoxelSize = true;
            st.voxelSize = 0.08f;
            st.minRegionArea = 0.6f;
            float[] bb = lay.bounds != null && lay.bounds.Length == 4 ? lay.bounds : new float[] { -5, 40, -15, 15 };
            Bounds area = new Bounds();
            area.SetMinMax(new Vector3(bb[0], lay.floorY - 1f, bb[2]), new Vector3(bb[1], lay.floorY + 2.6f, bb[3]));
            Data = NavMeshBuilder.BuildNavMeshData(st, sources, area, Vector3.zero, Quaternion.identity);
            if (Data == null)
            {
                Debug.LogError("[PH2] NavMesh build failed");
                return false;
            }
            NavMesh.RemoveAllNavMeshData();
            NavMesh.AddNavMeshData(Data);
            Debug.Log("[PH2] NavMesh built from " + walls + " house boxes and " + furniture + " furniture boxes");
            return true;
        }

        static bool Skip(Transform t)
        {
            while (t != null)
            {
                string n = t.name;
                if (n.StartsWith("Marco") || n.StartsWith("Remarco")) return true;
                if (n == "PuertasComunes" || n == "Elementos" || n == "Objetos_Para_Arrojar" || n == "Piso_Crujiente" ||
                    n == "Puerta_Final" || n == "Pasadisos" || n == "Psicopata_Datos" || n == "Jugador") return true;
                t = t.parent;
            }
            return false;
        }
    }
}
