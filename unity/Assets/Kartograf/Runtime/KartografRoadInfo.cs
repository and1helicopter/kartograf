// Картограф → Unity: what the roads of the map are, for the scripts of a game. It does nothing by itself.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Kartograf.Runtime
{
    public sealed class KartografRoadInfo : MonoBehaviour
    {
        [Serializable]
        public sealed class Road
        {
            [Tooltip("earth, gravel, cobbles, planks, asphalt")] public string surface;
            [Tooltip("Ширина без обочин, м · Width without shoulders, m")] public float width;
            [Tooltip("Обочина с каждой стороны, м · Shoulder on each side, m")] public float shoulder;
            public int lanes;
            public bool isMarked;
            [Tooltip("foot, horse, cart, car")] public string[] travel;
        }

        [Tooltip("В порядке roads в world.json · In the order of roads in world.json")] [SerializeField] private Road[] _roads = new Road[0];

        public IReadOnlyList<Road> Roads { get { return _roads; } }

        /// <summary>Called by the importer.</summary>
        public void Fill(Road[] roads) { _roads = roads; }
    }
}
